import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  buildPack,
  main,
  matchPrs,
  ratchetFor,
  ratchetSummary,
  renderPack,
  runIds,
} from "../../scripts/rescore-pack.ts";

const scorecard = {
  schemaVersion: 1,
  generatedAt: "2026-12-07T19:33:00Z",
  commit: "33347fccf263a49d0d6eb1f8fc78182bbc3fe6c5",
  axes: {
    D3: {
      name: "Tests",
      status: "partial",
      metrics: [
        { id: "coverage.branchRepo", status: "pass", value: 95, ratchet: 94.5, better: "higher" },
        { id: "mutation.score", status: "pass", value: 87.58, ratchet: 87, better: "higher" },
        { id: "flake", status: "gap", reason: "no artifact", plannedIn: "M6.3" },
      ],
    },
    D6: {
      name: "Performance",
      status: "partial",
      metrics: [
        {
          id: "bundle.route./panel",
          status: "pass",
          value: 182021,
          ratchet: 182343,
          better: "lower",
        },
        {
          id: "bundle.route./panel.target",
          status: "gap",
          reason: "UNMET rubric target (owner-gated exemption): 182021 B",
          plannedIn: "M6.3",
        },
      ],
    },
  },
  summary: {},
};
const ratchets = {
  coverage: {
    values: [{ key: "branchRepo", value: 94.5 }],
    $comment: "CI runs 47555971401 and 47558976986",
  },
  mutation: { values: [{ key: "score", value: 87 }], $comment: "nightly run 47897115403" },
  bundle: { mode: "enforce", regressionToleranceBytes: 512, rebaseline: { ciRun: "47558976986" } },
};
const prs = [
  { number: 1, title: "ci(mutation): raise floors to nightly" },
  { number: 2, title: "docs(adr): record deferral" },
  { number: 3, title: "perf: bundle budget" },
];

test("runIds finds the CI run ids cited in text and ignores short numbers", () => {
  assert.deepEqual(runIds("runs 47555971084 and 47558976986, 512 B, 87.58"), [
    "47555971084",
    "47558976986",
  ]);
  assert.deepEqual(runIds("none here"), []);
});

test("ratchetSummary lists mode, numbers (values array included) and cited run ids", () => {
  const summary = ratchetSummary("bundle", ratchets.bundle);
  assert.equal(summary.mode, "enforce");
  assert.deepEqual(summary.numbers, { regressionToleranceBytes: 512 });
  assert.deepEqual(summary.runIds, ["47558976986"]);
  assert.deepEqual(ratchetSummary("coverage", ratchets.coverage).numbers, { branchRepo: 94.5 });
  assert.equal(ratchetSummary("coverage", ratchets.coverage).mode, null);
});

test("ratchetFor maps a metric id to its ratchet file, with aliases", () => {
  const files = ["bundle", "coverage", "design-system", "security"];
  assert.equal(ratchetFor("bundle.route./panel", files), "bundle");
  assert.equal(ratchetFor("tokens.violations", files), "design-system");
  assert.equal(ratchetFor("alerts.open", files), "security");
  assert.equal(ratchetFor("unknown.metric", files), null);
});

test("matchPrs matches titles by axis keywords and nothing for an unknown axis", () => {
  assert.deepEqual(
    matchPrs("D3", prs).map((pr) => pr.number),
    [1],
  );
  assert.deepEqual(
    matchPrs("D8", prs).map((pr) => pr.number),
    [2],
  );
  assert.deepEqual(
    matchPrs("D6", prs).map((pr) => pr.number),
    [3],
  );
  assert.deepEqual(matchPrs("ZZ", prs), []);
});

test("buildPack flags owner-gated gaps, lists ratchet files per axis and hashes the scorecard", () => {
  const text = JSON.stringify(scorecard);
  const pack = buildPack({ scorecardText: text, ratchets, prs });
  assert.equal(pack.commit, scorecard.commit);
  assert.match(pack.scorecardSha256, /^[0-9a-f]{64}$/);
  const d3 = pack.axes.find((axis) => axis.id === "D3");
  const d6 = pack.axes.find((axis) => axis.id === "D6");
  assert.deepEqual(d3?.ratchets, ["coverage", "mutation"]);
  assert.equal(d3?.gaps[0]?.ownerGated, false);
  assert.equal(d6?.gaps[0]?.ownerGated, true);
  assert.deepEqual(d6?.ratchets, ["bundle"]);
  assert.equal(pack.ratchets.length, 3);
  assert.deepEqual(buildPack({ scorecardText: text, ratchets, prs }), pack);
});

test("buildPack rejects a scorecard without axes", () => {
  assert.throws(() => buildPack({ scorecardText: "{}", ratchets }), /no axes/);
  assert.throws(() => buildPack({ scorecardText: "not json", ratchets }));
});

test("renderPack is deterministic and shows the commit, run ids, gaps and PRs", () => {
  const pack = buildPack({ scorecardText: JSON.stringify(scorecard), ratchets, prs });
  const markdown = renderPack(pack);
  assert.equal(renderPack(pack), markdown);
  assert.match(markdown, /Commit: 33347fcc/);
  assert.match(markdown, /47558976986/);
  assert.match(markdown, /### D6 Performance: partial/);
  assert.match(markdown, /gap `bundle.route.\/panel.target`/);
  assert.match(markdown, /1 \(1 owner-gated\)/);
  assert.match(markdown, /#1 ci\(mutation\)/);
});

test("main writes the markdown and json packs and needs a scorecard", () => {
  const dir = mkdtempSync(join(tmpdir(), "rescore-"));
  const card = join(dir, "scorecard.json");
  writeFileSync(card, JSON.stringify(scorecard));
  const out = join(dir, "pack.md");
  const json = join(dir, "pack.json");
  assert.equal(main(["--scorecard", card, "--out", out, "--json", json], process.cwd()), 0);
  assert.match(readFileSync(out, "utf8"), /# Re-score evidence pack/);
  assert.equal(JSON.parse(readFileSync(json, "utf8")).commit, scorecard.commit);
  const errors: unknown[] = [];
  const saved = console.error;
  console.error = (...args: unknown[]) => void errors.push(args);
  try {
    assert.equal(main([], process.cwd()), 2);
  } finally {
    console.error = saved;
  }
  assert.equal(errors.length, 1);
});
