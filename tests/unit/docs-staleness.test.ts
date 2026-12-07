import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

// Staleness checks (M6.2): claims in the README, the observability reference and the agent skills
// are compared with the repository itself, offline and deterministically (the age check uses the
// date of the HEAD commit, never the wall clock). The generated references (routes, permissions,
// environment variables) have their own drift tests: routes-doc, permissions-doc, env-doc.

const read = (file: string) => readFileSync(file, "utf8");
const readme = read("README.md");
const pkg = JSON.parse(read("package.json")) as {
  devDependencies: Record<string, string>;
  engines: { node: string };
  scripts: Record<string, string>;
};

describe("README claims match the repository", () => {
  it("names the Node version of .nvmrc", () => {
    const claimed = /Node (\d+\.\d+\.\d+) \(`\.nvmrc`\)/.exec(readme)?.[1];
    assert.ok(claimed, "README states the Node version next to .nvmrc");
    assert.equal(claimed, read(".nvmrc").trim());
    const major = Number(claimed.split(".")[0]);
    assert.match(pkg.engines.node, new RegExp(`>=${major}\\b`));
  });

  it("names the TypeScript major version that is installed", () => {
    const claimed = /TypeScript (\d+) \(strict\)/.exec(readme)?.[1];
    assert.ok(claimed, "README states the TypeScript major version");
    assert.equal(pkg.devDependencies.typescript?.split(".")[0], claimed);
    assert.equal(JSON.parse(read("tsconfig.json")).compilerOptions.strict, true);
  });

  it("lists exactly the OAuth providers the server can configure", () => {
    const claimed = /OAuth sign-in \(([^)]+)\)/.exec(readme)?.[1];
    assert.ok(claimed, "README lists the OAuth providers");
    const auth = read("src/server/auth.ts");
    const implemented = [...auth.matchAll(/label: "([A-Za-z]+)"/g)].map((m) => m[1]).sort();
    assert.deepEqual(
      claimed
        .split(",")
        .map((name) => name.trim())
        .sort(),
      implemented,
    );
  });

  it("names the quality tools that actually run in CI or package scripts", () => {
    const evidence = [read(".github/workflows/ci.yml"), read("package.json"), read("biome.json")]
      .join("\n")
      .toLowerCase();
    for (const tool of ["biome", "knip", "gitleaks", "zizmor", "playwright", "axe-core"])
      assert.ok(evidence.includes(tool), `${tool} is claimed by the README but absent`);
    assert.match(readme, /`ci-gate`/);
    assert.match(read(".github/workflows/ci.yml"), /^ {2}ci-gate:/m);
  });

  it("states no number the repository cannot back", () => {
    // Only versions are allowed as numbers; scores, counts and percentages belong in the scorecard.
    const prose = readme
      .split("\n")
      .filter((line) => !/^\s*(<|\||```|-?\s*\[)/.test(line))
      .join("\n")
      .replace(/`[^`]*`/g, "");
    const loose = [...prose.matchAll(/\b\d+(?:[.,]\d+)?\s*(?:%|\/\s*100|ms|s\b|tests?|axes)/gi)];
    assert.deepEqual(
      loose.map((m) => m[0]),
      [],
    );
  });
});

describe("observability reference matches the code", () => {
  const doc = read("docs/reference/observability.md");
  const source = read("src/server/observability.ts");
  const config = [read("src/server/observability-config.ts"), read("src/server/env-parse.ts")].join(
    "\n",
  );

  it("documents every fixed operation and outcome, and only those", () => {
    const declared = /type SafeOperation = ([^;]+);/.exec(source)?.[1] ?? "";
    const operations = [...declared.matchAll(/"([a-z_]+)"/g)].map((m) => m[1] as string);
    assert.ok(operations.length >= 3);
    for (const operation of operations)
      assert.ok(doc.includes(`\`${operation}\``), `${operation} missing from the reference`);
    for (const outcome of /type Outcome = ([^;]+);/.exec(source)?.[1]?.match(/"[a-z]+"/g) ?? [])
      assert.ok(doc.includes(`\`${outcome.slice(1, -1)}\``), `${outcome} missing`);
  });

  it("documents exactly the switches the server reads", () => {
    const table = doc.slice(
      doc.indexOf("| Server-only switch"),
      doc.indexOf("Only fixed operations"),
    );
    const documented = [...table.matchAll(/^\| `([A-Z_]+)`/gm)].map((m) => m[1] as string).sort();
    const read_ = [
      ...new Set(
        [...config.matchAll(/\b((?:OBSERVABILITY|OPS_TELEMETRY)(?:_[A-Z]+)+)\b/g)].map(
          (m) => m[1] as string,
        ),
      ),
    ].sort();
    assert.deepEqual(
      documented.filter((name) => !read_.includes(name)),
      [],
      "documented, unread",
    );
    for (const name of read_)
      assert.ok(
        documented.includes(name) || doc.includes(name),
        `${name} is read but undocumented`,
      );
  });

  it("every metric the dashboard and the alerts use is exported by the server", () => {
    const exported = new Set(source.match(/pequeverso_backoffice_[a-z_]+/g));
    for (const file of [
      "observability/backoffice-dashboard.json",
      "observability/backoffice-alerts.yml",
    ])
      for (const metric of read(file).match(/pequeverso_backoffice_[a-z_]+/g) ?? []) {
        const base = metric.replace(/_(bucket|count|sum)$/, "");
        assert.ok(exported.has(metric) || exported.has(base), `${file}: ${metric} is not exported`);
      }
  });
});

describe("agent skills are fresh and routable", () => {
  const names = readdirSync(".agents/skills").filter((n) =>
    existsSync(`.agents/skills/${n}/SKILL.md`),
  );
  const head = execFileSync("git", ["log", "-1", "--format=%cs"], { encoding: "utf8" }).trim();
  const STOP = new Set(
    "the and for with that this when use not from into over only even also your their about what which".split(
      " ",
    ),
  );
  const words = (text: string) =>
    new Set((text.toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? []).filter((w) => !STOP.has(w)));
  const description = (name: string) => {
    const text = /^description: "(.*)"$/m.exec(read(`.agents/skills/${name}/SKILL.md`))?.[1] ?? "";
    return text.split(/ Not for /)[0] as string;
  };

  it("every skill was reviewed within 180 days of the latest commit", () => {
    assert.ok(names.length >= 7);
    for (const name of names) {
      const reviewed = /last-reviewed: "(\d{4}-\d{2}-\d{2})"/.exec(
        read(`.agents/skills/${name}/SKILL.md`),
      )?.[1];
      assert.ok(reviewed, `${name} has last-reviewed`);
      const age = (Date.parse(head) - Date.parse(reviewed)) / 86_400_000;
      assert.ok(age >= 0, `${name} was reviewed after the latest commit`);
      assert.ok(age <= 180, `${name} was last reviewed ${Math.round(age)} days before ${head}`);
    }
  });

  it("every positive trigger query shares vocabulary with its own skill description", () => {
    for (const name of names) {
      const own = words(description(name));
      const queries = (
        JSON.parse(read(`.agents/skills/${name}/evals/triggers.json`)) as {
          queries: { query: string; should_trigger: boolean }[];
        }
      ).queries.filter((q) => q.should_trigger);
      const silent = queries.filter((q) => ![...words(q.query)].some((w) => own.has(w)));
      // A routing eval that cannot match a single word of its skill is a stale or misfiled query.
      assert.ok(
        silent.length <= Math.floor(queries.length / 3),
        `${name}: ${silent.map((q) => q.query).join(" | ")}`,
      );
    }
  });
});
