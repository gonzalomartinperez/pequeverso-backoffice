// Lighthouse over the preview stack (scripts/backoffice-stack.ts: production build, fake IdP,
// SYNTHETIC mock ops). Enforced: a budget miss exits 1, except the documented `unmetBudgets` of
// quality/ratchets/lighthouse.json, which are reported as notices and gated at their recorded
// replacement. A partial sample (fewer successful runs than --runs, after one retry per run) and any
// infrastructure failure also exit non-zero.
//
//   node scripts/lighthouse-ci.ts --lighthouse-bin <path> [--base http://localhost:3241]
//     [--idp http://127.0.0.1:8238] [--runs 5] [--out lighthouse-out]
//
// Chromium is Playwright's, launched with a debugging port; Lighthouse attaches with --port, so
// the sign-in cookie created through the fake IdP is shared with the audited tab. `/ingresar` is
// audited first (anonymous), then the session is created and `/panel` is audited.
// Playwright Chromium is not stock Chrome (different build and flags), so absolute numbers are
// comparable only with other runs of this harness, never with PageSpeed Insights or desktop Chrome.
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import {
  type Budgets,
  evaluate,
  extractRun,
  type RunMetrics,
  renderMarkdown,
  type Summary,
  summarize,
  type UnmetBudgets,
} from "./lighthouse-summary.ts";

const argv = process.argv.slice(2);
const flag = (name: string, fallback?: string) => {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : fallback;
};
const bin = flag("--lighthouse-bin");
if (!bin) throw new Error("--lighthouse-bin is required");
const base = flag("--base", "http://localhost:3241") as string;
const idp = flag("--idp", "http://127.0.0.1:8238") as string;
const runs = Number(flag("--runs", "5"));
const out = flag("--out", "lighthouse-out") as string;
if (!Number.isInteger(runs) || runs < 1) throw new Error("--runs must be a positive integer");
/** A free loopback port chosen by the kernel, so a busy 9333 cannot break the run. */
const port = await new Promise<number>((resolve, reject) => {
  const probe = createServer();
  probe.once("error", reject);
  probe.listen(0, "127.0.0.1", () => {
    const { port: free } = probe.address() as { port: number };
    probe.close(() => resolve(free));
  });
});
mkdirSync(out, { recursive: true });

function lighthouse(url: string, file: string, desktop: boolean): Promise<void> {
  const args = [
    url,
    `--port=${port}`,
    "--output=json",
    `--output-path=${file}`,
    "--only-categories=performance,accessibility,best-practices",
    "--quiet",
    ...(desktop ? ["--preset=desktop"] : []),
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(bin as string, args, { stdio: ["ignore", "inherit", "inherit"] });
    const timer = setTimeout(() => child.kill("SIGKILL"), 180_000);
    child.once("error", reject);
    child.once("close", (code) => {
      clearTimeout(timer);
      code === 0 ? resolve() : reject(new Error(`lighthouse exited with ${code} for ${url}`));
    });
  });
}

const results: Record<string, Summary> = {};
async function audit(name: string, path: string, desktop: boolean) {
  const collected: RunMetrics[] = [];
  for (let run = 1; run <= runs; run++) {
    const file = join(out, `${name}-${run}.json`);
    // One retry per run absorbs a browser hiccup; a run that fails twice leaves a partial sample.
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await lighthouse(`${base}${path}`, file, desktop);
        collected.push(extractRun(JSON.parse(readFileSync(file, "utf8"))));
        break;
      } catch (error) {
        console.error(
          `${name} run ${run} attempt ${attempt} failed: ${error instanceof Error ? error.message : error}`,
        );
      }
    }
  }
  // A median over a partial sample (3 of 5) is not the recorded median of 5: infrastructure failure.
  if (collected.length < runs)
    throw new Error(
      `${name}: only ${collected.length}/${runs} runs succeeded (partial sample rejected)`,
    );
  results[name] = summarize(collected);
  console.log(name, JSON.stringify(results[name]));
}

const lighthousePackage = JSON.parse(readFileSync("quality/lighthouse/package.json", "utf8")) as {
  dependencies: { lighthouse: string };
};
const version = lighthousePackage.dependencies.lighthouse;
const summaryPath = join(out, "lighthouse-summary.json");
const ratchet = JSON.parse(readFileSync("quality/ratchets/lighthouse.json", "utf8")) as {
  budgets: Budgets;
  unmetBudgets?: UnmetBudgets;
};

function report(complete: boolean): string[] {
  const verdicts = Object.entries(results).map(([name, summary]) =>
    evaluate(name, summary, ratchet.budgets, ratchet.unmetBudgets),
  );
  const misses = verdicts.flatMap((v) => v.misses);
  const unmet = verdicts.flatMap((v) => v.unmet);
  if (process.env.GITHUB_ACTIONS)
    for (const note of unmet) console.log(`::notice title=lighthouse::${note}`);
  const markdown = renderMarkdown(results, misses, version, unmet);
  console.log(markdown);
  writeFileSync(
    summaryPath,
    `${JSON.stringify({ lighthouseVersion: version, stack: "synthetic preview stack", complete, runs, results }, null, 2)}\n`,
  );
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  return misses;
}

let complete = false;
let failure: unknown;
let misses: string[] = [];
const profile = mkdtempSync(join(tmpdir(), "lh-profile-"));
const context = await chromium.launchPersistentContext(profile, {
  headless: true,
  args: [`--remote-debugging-port=${port}`],
});
try {
  await audit("signin_mobile", "/ingresar", false);
  await audit("signin_desktop", "/ingresar", true);

  const identity = await fetch(`${idp}/__identity`, {
    method: "POST",
    body: JSON.stringify({ email: "owner@example.test", sub: "owner", email_verified: true }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!identity.ok) throw new Error(`fake IdP rejected the identity: HTTP ${identity.status}`);
  const page = await context.newPage();
  await page.goto(`${base}/ingresar`);
  await page.getByRole("button", { name: "Continuar con Proveedor de prueba" }).click();
  await page.waitForURL(/\/panel$/);
  await page.close();

  await audit("dashboard_mobile", "/panel", false);
  await audit("dashboard_desktop", "/panel", true);
  complete = true;
} catch (error) {
  failure = error;
} finally {
  await context.close();
  // Partial medians are still worth uploading when a later target fails.
  misses = report(complete);
}
if (process.env.GITHUB_ACTIONS)
  for (const miss of misses) console.log(`::error title=lighthouse::${miss}`);
if (failure) {
  console.error(failure instanceof Error ? failure.message : failure);
  process.exit(1);
}
process.exit(misses.length ? 1 : 0);
