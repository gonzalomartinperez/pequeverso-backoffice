# Continuous integration

[ci.yml](../.github/workflows/ci.yml), named **CI**, is the single entry point for pull requests into
`develop` or `main`, pushes to either branch, merge groups and manual dispatch. Changes follow task
branch → `develop` → `main`.

## Profiles and the single required check

The first job, `classify`, is the `engineering-standards` reusable workflow pinned by SHA (see
[standards.lock](../standards.lock)). It reads the changed files, branch and labels against
[.github/ci-profile.json](../.github/ci-profile.json) and emits the list of jobs to run; every other
job runs only when listed. It fails closed: a file outside every profile, a diff error, a change to
the profile map, a push, a Dependabot branch (`deps-weekly`) or a `develop` → `main` PR (`release`)
runs everything. A unit test keeps every tracked file inside some profile.

| Job ID | Check name | Runs for | Verification |
| --- | --- | --- | --- |
| `classify` | classify | always | Profile and job list |
| `security` | security / … | every PR (base) | zizmor (low and above), actionlint, gitleaks on the PR commits, dependency review |
| `secrets` | Secret scan | every PR (base) | Redacted full-history gitleaks scan |
| `docs` | Docs checks | docs, code, contract, workflow | Public-file scan, local links, skills catalog (Node built-ins, no install), markdownlint (`.markdownlint-cli2.jsonc`) and offline lychee link and anchor check, with the engineering-standards action pins. Vale is not run: it is optional in the ecosystem standard and absent from its v1.0.0 docs workflow |
| `static` | Static checks | code, database, container, contract, workflow | `npm run setup` (install and `check:fast`), dependency audit, knip |
| `mutation` | Mutation (incremental, changed scoped modules) | mutation paths (scoped modules, Stryker config, gate scripts, ratchet), workflow | Stryker runs on up to eight changed scoped files and runs the full scope when more than eight change. `scripts/mutation-gate.ts` checks every changed scoped file against `quality/ratchets/mutation.json`. Same-repository release PRs skip the run. [Decision](decisions/0018-test-runner-decision.md) |
| `build` | Production build | code, contract, workflow | `next build` once; the `.next` output is the browser job's artifact |
| `database` | Database tests | code, database paths, contract, workflow | Mandatory PostgreSQL migrations and IAM integration suite, merged coverage and its gates |
| `container` | Container verification | container paths, workflow | Bake build of both images, metadata, image gates, smoke and restore drill |
| `browser` | Browser tests (1/3 to 3/3) | code, contract, workflow | The build artifact (served on port 3241 with product analytics reads OFF and on port 3242 with them ON, same database and mock), disposable PostgreSQL, fake identity provider, synthetic ops data; sharded three ways by spec file; pull requests run chromium and mobile-webkit (iPhone 15), push and merge queue run all projects; `PW_FAIL_ON_FLAKY=1` makes a pass on retry fail the job |
| `lighthouse` | Lighthouse | code, contract, workflow | Reuses the build artifact; `/ingresar` and `/panel`, mobile and desktop, median of 5, budgets enforced (see Performance budgets) |
| `attest` | Release-candidate provenance and SBOM | push to develop or main | Attests build provenance and the CycloneDX SBOM of the saved release-candidate image archive and verifies both with `gh attestation verify` (see Image gates); pull requests only record that it is push-only |
| `visual` | Visual tests | code, contract, workflow | `scripts/visual.sh`: the production stack on the runner (frozen clock, `tests/visual/frozen-clock.ts`), Playwright inside the digest-pinned image matching `@playwright/test`, `maxDiffPixelRatio` 0.002. The `matrix` project (`tests/visual/matrix.ts`) compares 100 baselines in `tests/visual/baselines/`: 10 routes x 2 themes x 3 widths, the empty, error and loading states of Resumen, Ejecuciones and Consumo, and the refused-identity sign-in; `tests/unit/visual-manifest.test.ts` fails on a missing or extra file. Regenerate only through `npm run test:visual -- --update-snapshots=all` in the pinned image, from one SHA, and review the diff images |
| `ci-gate` | ci-gate | always | Fails on a failed or cancelled job and on a skipped job the profile expected |
| `checks` | Required checks | always | Compatibility alias: green only when `ci-gate` is green |

A docs-only PR runs `classify`, `security`, `secrets`, `docs` and the gate. Budgets (ecosystem 6.2,
backoffice): PR critical path p50 6 min, p95 12 min; docs-only p50 2 min.

**Required check swap (M1.3, owner).** The ruleset still requires **Required checks**, which now
mirrors `ci-gate`, so there is no enforcement gap. The owner adds `ci-gate` as required, and only
after both contexts are green on one PR retires **Required checks** and then removes the `checks`
alias job in a follow-up PR.

Each custom job verifies that its checkout equals the event SHA and records that SHA, the workflow
revision, the run ID and (for PR events) the head and base SHAs. Only obsolete PR runs are
cancelled. Production deployment, image publication, real OAuth, model calls and paid services are
not part of this workflow. The default token has no permissions; jobs receive only read access and
do not persist credentials.

## Coverage and local verification

The kit interaction suite (`tests/kit`, `playwright.kit.config.ts`) runs as a step of the `browser`
job. `/__kit` exists only outside production builds, so it serves the page with `next dev` on port
3243 (placeholder environment, no PostgreSQL, no ops data) and checks dialog and sheet focus,
menu, tooltip, toast live region, switch, loading button, tabs, reduced motion and axe in both
themes. Pull requests run `npm run test:kit` (chromium and webkit); push and manual runs add
firefox. `next dev` rewrites `AGENTS.md` and `next-env.d.ts`; revert them after a local run.

The browser configuration has a `setup` project (signs the owner in through the fake IdP, invites
and admits a viewer, and stores both sessions under the gitignored `tests/browser/.auth/`) and the
engine projects chromium, firefox, webkit, mobile-webkit (iPhone 15) and mobile-chromium (Pixel 7),
all depending on `setup`. Pull requests run `npm run test:browser:pr` (chromium and mobile-webkit)
and install only those engines; push, merge queue and manual runs run every project, which is the
nightly engine set; `browser-nightly.yml` (not a ci-gate prerequisite) runs every project on a schedule, with `failOnFlakyTests`, and on pull requests that touch it. GitHub fires schedules from the default branch, which is `develop`, so it runs nightly (latest schedule run 47872499618, 2026-12-07, success).
`retries: 1` on CI; a pass on retry is flaky and `failOnFlakyTests` (`PW_FAIL_ON_FLAKY=1`) fails the
job on every pull request and push. The JSON reports keep every attempt and are uploaded as the
`playwright-results` artifact; the scorecard counts them as `flake.count` (ratchet 0,
`quality/ratchets/flake.json`). Pull requests also repeat each changed `tests/browser/*.spec.ts`
(at most six) three times with `--retries=0`. `backoffice.spec.ts` was split by area with every test
kept (70 listed IDs before the split, the same 70 after, plus the new setup and viewer tests).
The Browser job is sharded three ways (`--shard=N/3`, whole spec files, `setup` runs in every
shard; the kit suite runs in shard 3, the changed-spec repeat in shard 1); it took 13 minutes in one
job. CI wall-clock is tracked in `quality/ratchets/ci-duration.json` (p50 and p95 over the last 30
green pull-request runs, measured on 2026-12-05 before the sharding: 6.6 and 17.2 minutes, warn
mode); the profile budgets (p50 6, p95 12 minutes for code changes) are the targets and the p95
target is not met yet. Lower the ratchet once 30 runs after the change exist.
Fake-provider tests do not verify real provider credentials.

Run `nvm use` and `npm ci`, then:

```sh
npm run check
npm run test:db
npm run test:browser
```

Database and browser verification require their documented isolated fixtures; see
[verification.md](explanation/history/verification-2026-10.md). Container smoke remains in the hosted container job. A
source-only review or local policy-test pass does not establish database, browser or container
success. Hosted checks must pass on the exact proposed head and again after integration before
reporting the new workflow verified.

## Mutation testing

The `mutation` job and the `mutation-nightly` workflow run StrykerJS on `node:test` through the
tap-runner over the scope in `stryker.config.json` ([ADR 0018](decisions/0018-test-runner-decision.md)).
`mutation-nightly` is not a `ci-gate` prerequisite. GitHub fires `schedule` from the default branch,
which is `develop`, so it runs every night (run 47660909256 on 2026-12-06 and run 47874075769 on
2026-12-07 both succeeded). Its `pull_request` trigger also runs when a PR changes
`.github/workflows/mutation-nightly.yml`.
Locally: `nice npm run test:mutation` (full) or `npm run test:mutation -- --mutate <file>`.

## Merged coverage gate

The `database` job runs `npm run coverage` (`scripts/coverage.ts`): the unit and the PostgreSQL
integration suites under one `NODE_V8_COVERAGE` directory, merged by `c8` into
`coverage/lcov.info` and `coverage/coverage-summary.json` (uploaded as the `coverage` artifact;
needs `DATABASE_URL`). `npm test` stays fast and unchanged. The `code` profile adds the `database`
job, so every code PR (including `src/shared/**` and `tests/unit/**`) runs the gate. On push and
merge-queue runs only the floors and the ratchet run (no base needed); on pull requests two
dependency-free scripts then gate the result ([decision](decisions/0009-coverage-c8-merged.md)):

- `scripts/check-coverage.ts`: branch floor 80% whole repo; branch coverage of
  `src/features/auth/**` and `src/server/auth.ts` has a 90% floor (the plan target, met since M5); 80% line coverage of the IAM store file; and the raise-only ratchet
  `quality/ratchets/coverage.json` (measured values rounded down; a PR may raise it, never lower
  it: the script compares it with the base revision). Every ratchet key must be a finite number in
  [0, 100]; a missing key, a non-number, an empty file set or an unresolvable base ref fails closed.
  The base is the merge commit's first parent (CI checks out the PR merge ref), else the merge base.
- `scripts/diff-coverage.ts`: changed executable lines under `src/**` need 90% coverage everywhere,
  and the branches on changed auth lines (BRDA records) need 90% too (lcov plus `git diff -U0`). A BRDA record is attributed to the line where its branch starts, so a changed line that only continues a multi-line condition is not counted; a changed auth `.ts` file with no BRDA records at all fails the gate instead of passing on 0/0. A changed `src/**/*.ts` file missing from lcov
  fails unless it is type-only; changed `.tsx` lines are unmeasured and their count is printed.

Both gates read only standard lcov and the istanbul `coverage-summary.json` (no c8-specific
assumptions), so they survive the planned move to Vitest and `@vitest/coverage-v8` (M2.2); only
`scripts/coverage.ts` is c8-specific.

Both have fixture tests, including failing cases, in `tests/unit/coverage-gate.test.ts`. Locally:
`DATABASE_URL=... npm run coverage && npm run coverage:check`.

The unit suite includes [ci-profile.test.ts](../tests/unit/ci-profile.test.ts): every tracked file
is in a profile, every job is gated on `classify` and named in the map, `ci-gate` needs every job
and pins the standards action, the alias passes only on a green gate, and workflow and required
status names never collide. The fail-closed aggregation itself is tested in `engineering-standards`.

The [skill catalog validator](../scripts/check-skills.ts) runs in the existing static
file/docs/skills step. Its [filesystem negative cases](../tests/unit/skills.test.ts) run
through the existing `npm test` unit glob before that step. They check actual directory
links and resources without executing procedures or contacting services. See
[agent skills](reference/agent-skills.md) for the canonical catalog and limits. No new job,
optional gate, permission or status context is introduced.

## Property and fuzz tests

`npm test` includes the property and validator fuzz suites with 100 runs per property.
`FC_NUM_RUNS` controls domain properties; `FC_FUZZ_RUNS` controls each validator mutation
property. Set `FC_SEED` to replay a seed; otherwise fast-check chooses a random seed.
Failures retain fast-check's seed, shrink path and shrunk counterexample in the test log.
To replay a particular failure, use its seed and inputs (or fast-check's reported `path`
in the failing assertion's options).

Run `npm run test:property:nightly` for 1,000 domain runs and 5,000 fuzz runs per property:

```sh
FC_NUM_RUNS=1000 FC_FUZZ_RUNS=5000 node --test tests/unit/properties.test.ts tests/unit/validator-fuzz.test.ts
```

Nightly workflow wiring is deferred to M2.10. Tests use committed synthetic examples,
bounded mutations and explicit invitation timestamps, with no network calls.

## Performance budgets (enforced, M2.8 and audit task 7)

- **Bundle**: the `build` job runs `node scripts/check-bundle.ts` after the build. Next 16
  (`--webpack`) has no `app-build-manifest.json` and no `route-bundle-stats.json`; first-load JS
  per route is `rootMainFiles` (build-manifest.json) plus the JS paths in the route's
  `server/app/<route>/page_client-reference-manifest.js`, gzipped (level 9). Fonts are the
  `.woff2` files in `public/fonts`; the Recharts guard is the chunk containing the `recharts-` class
  prefix (none since M5.7, [ADR 0012](decisions/0012-owned-svg-charts.md)). Budgets (170 KiB gz per route, 160 KiB fonts) and measured baselines live in
  `quality/ratchets/bundle.json`. The step is enforced: a regression past the CI-recorded baseline
  (512 B tolerance), a route over budget that is not in `budgetUnmet`, a route without a baseline and a
  baselined route missing from the build all fail the job. Every route is under the 170 KiB budget
  since #228 (the Better Auth browser client loads on demand; largest `/panel/accesos/auditoria` at
  173,200 B gz in CI run 48003808843), so `budgetUnmet` is empty. The owner decision recorded on
  2026-12-07 was to cut the code to fit, not to raise the budget.
- **Lighthouse**: the `lighthouse` job of `ci.yml` (a `ci-gate` prerequisite, listed in
  `.github/ci-profile.json`). It reuses the `next-build` artifact, starts
  `scripts/backoffice-stack.ts` (synthetic data, fake identity provider) and runs
  `scripts/lighthouse-ci.ts`: `/ingresar` and `/panel`, mobile and desktop, 5 runs each (a run is
  retried once; a partial sample fails), median per metric, printed in the job summary and uploaded as
  the `lighthouse-summary` artifact. A median that misses `budgets` fails, except the documented
  `unmetBudgets` (dashboard mobile LCP, enforced at 2500 ms against the 2000 ms budget). The pinned `lighthouse` is
  installed with `npm ci --prefix quality/lighthouse` from its own lockfile (exact version, reviewed
  by Dependabot in the weekly group); the application `package.json` is untouched. Playwright
  Chromium is not stock Chrome, so numbers compare only with other runs of this harness, not with
  PageSpeed Insights.
- **Re-baselining**: a bundle or Lighthouse baseline may rise only from CI-measured values, with
  `rebaseline: { ciRun, reason }` in the ratchet file (a new run id) and the PR body naming the run;
  the scorecard base comparison accepts nothing else.

## Standards drift

[drift](../.github/workflows/drift.yml) runs the pinned `engineering-standards` drift check on every
pull request, weekly and on demand: byte-matched files listed in [standards.lock](../standards.lock)
must equal the release templates and the Dependabot file must follow the weekly-group policy. It is
advisory today (not part of **Required checks**); `tests/unit/standards-lock.test.ts` keeps every
standards pin equal to the lock. The shared PR template carries no repository commands: before a
PR run `npm run check`, `npm run test:db` and `npm run test:browser` (see `AGENTS.md`).

## Image gates

Grype downloads its vulnerability database on every run, so a newly published fixable high or
critical advisory can turn the container job red without a code change; the fix is a base-image
digest move or a signed Debian security pin. The PostgreSQL artifact pins its security packages to
exact Debian versions and is built without cache, so a superseded version fails the build loudly;
refresh the pins from the Debian archive (or move the base digest) in a normal task PR.

The `attest` job (push to develop or main) saves the release-candidate app image
(`docker save`, kept one day as `rc-image`), attests build provenance and the CycloneDX SBOM of the
same image against the archive's SHA-256 digest with `actions/attest`, verifies both with
`gh attestation verify --repo`, and keeps the bundles as `rc-provenance` (30 days). The subject is
the archive, not a registry digest, because publication to GHCR stays off until M7 (DR-13).

## Scheduled supply-chain workflows

All three call or copy the pinned `engineering-standards` v1.0.0 templates:

| Workflow | When | What |
| --- | --- | --- |
| [deps-weekly-guard](../.github/workflows/deps-weekly-guard.yml) | Monday 10:30 ART and Dependabot PR events | At most one open Dependabot PR (older one superseded with a comment), branch kept up to date, `needs-fix` label and one tracking issue when CI is red |
| [vuln-daily](../.github/workflows/vuln-daily.yml) | Daily 07:00 ART | Records findings silently in one pinned `vuln` tracking issue; only the Monday run posts the weekly summary that notifies (OD-75) |
| [scorecard](../.github/workflows/scorecard.yml) | Weekly and on pushes to `main` | OpenSSF Scorecard with SARIF upload; the first run is the baseline |

GitHub runs scheduled and manually dispatched workflows only from the default branch (`main`), so
these start when `develop` is promoted (M7); the guard's pull-request trigger works on `develop`
now. CodeQL uses the repository's default setup (no workflow file), an owner setting.

## ZAP baseline (nightly, not a gate)

[zap-nightly](../.github/workflows/zap-nightly.yml) builds the app, starts the preview stack
(disposable PostgreSQL, mock ops, fake IdP; synthetic data) and runs the OWASP ZAP baseline
(passive) scan twice with the official image pinned by digest: the anonymous `/ingresar`, and
`/panel` with the fixture owner's session cookie taken from a fake-IdP sign-in
(`scripts/zap-session.ts`, injected through a ZAP replacer rule). Triage lives in
[`.zap/rules.tsv`](../.zap/rules.tsv) (each rule needs a reason comment). `scripts/zap-gate.ts`
fails the job on any remaining High alert; Medium and lower stay visible in the HTML and JSON
report artifact (`zap-reports`, 14 days). It is not a `ci-gate` prerequisite. The baseline does
not attack; an active scan and spider-driven coverage of every panel route are follow-ups.
It runs nightly from `develop` (the default branch; run 47906246702 on 2026-12-07 succeeded); the
pull-request trigger, limited to the workflow and its helper scripts, and `workflow_dispatch` also run it. The pinned digest moves in a
normal task PR (resolve it from the registry without pulling).

## Quality nightly (scorecard and contract drift)

[quality-nightly](../.github/workflows/quality-nightly.yml) is not a `ci-gate` prerequisite. The
`Scorecard` job runs `scripts/scorecard.ts`: it measures guard violations, type errors, lint
suppressions and missing doc links, reads every `quality/ratchets/*.json`, and writes
`scorecard.json` (artifact `scorecard-<sha>`, 30 days) validated against
`quality/scorecard.schema.json`. Every axis of the master-plan scorecard has a measured value or a
named gap with a reason and the milestone that closes it; a gap is never a number. It fails when a
measurement is worse than its ratchet, when a command crashes or a ratchet or artifact is incomplete,
and (on pull requests, `--base origin/<base>`) when a ratchet file is looser than at the base branch (a file may set `"mode": "warn"` for the 14-day maturity
window). The job downloads the latest green develop artifacts and passes them: `--coverage`,
`--bundle`, `--lighthouse`, `--mutation` (nightly report), `--flake` (Playwright JSON of every
shard), `--ci-runs` (p50 and p95 of the last 30 green pull-request runs) and `--alerts` (open high
or critical code-scanning alerts). An input that cannot be fetched leaves a named gap, never a zero.
An axis with any named gap reports `partial`, never `pass`; the run prints every gap and whether it
is judged by the evaluator or only waiting for an artifact.

On pull requests, `--allow-missing-routes` (which needs `--base`) waives only the routes that the
change newly baselines in `quality/ratchets/bundle.json` and that the latest green develop bundle
artifact predates: each becomes a named D6 gap. A route that the base revision already baselines and
the artifact lacks still fails (a real missing measurement), and a route that disappeared from the PR's
own build fails the required `check-bundle` step in `ci.yml`, which compares the PR's build with its
baselines. Scorecard measures the new route once a develop artifact includes it. Scheduled and
manually dispatched runs never pass the flag, so they fail on any missing baselined route.

The `Contract drift` job runs `scripts/contract-drift.ts`: it fetches the pinned producer files
from the API repository's `develop` branch over public raw GitHub URLs (no token), reports
byte drift against `contracts/*/source.json` and runs this repository's own validators on the API's
examples. Any drift or breakage fails the job and is written to the job summary; no issue is
opened (that would need `issues: write`) and pins are never updated automatically: re-pin in a
normal task PR. `schedule` runs nightly from `develop` (the default branch); the pull-request trigger, limited
to the workflow, the two scripts and `quality/**`, and `workflow_dispatch` also run it. The latest
scheduled run of `quality-nightly` on 2026-12-07 (run 47901094586) **failed**; its cause is not
recorded here yet.

## Expected-red tests

Tests for features that do not exist yet are marked `{ todo: "M<k>.<n> ..." }` (reported, never
failing) and listed in `quality/ratchets/known-failures.json`;
`tests/unit/known-failures.test.ts` fails when a listed test vanishes or stops being todo, or a
todo test is unlisted. Today: log redaction and `x-request-id` (owner M4.7).

## Release automation

Open a version-bump PR into `develop`. Update `package.json` and the root lockfile's version metadata,
move the reviewed entries into a dated `## [X.Y.Z] - YYYY-MM-DD` section of [the changelog](../CHANGELOG.md),
and keep the `## [Unreleased]` heading for subsequent changes. The redesign ships as 2.0.0 at M7
(PVB-D13).

After the owner-approved `develop` → `main` release PR merges, the [Release workflow](../.github/workflows/release.yml)
uses `GITHUB_TOKEN` to tag the merge commit `vX.Y.Z` and publish a GitHub Release from the
matching changelog section (releases published after the owner enables immutable releases are immutable; the setting is not retroactive). An existing published release is left in place. A draft or a bare tag
requires manual resolution, and a missing section fails the run if the version has no published
release. The backoffice image is published separately at M7. See the
[release automation decision](decisions/0015-release-automation-version-pr.md).

## Node LTS trial

[Node LTS trial](../.github/workflows/node-matrix.yml) runs type checking, unit tests and the
production build on Node 24 and Node 26 for pull requests into and pushes to `develop` during the
two-week trial of [ADR 008](decisions/0008-node-26-trial.md). It is advisory: not a required context and
not part of **Required checks**.

## Re-score evidence pack

`node scripts/rescore-pack.ts --scorecard <scorecard.json> [--prs <merged-prs.json>] [--out pack.md] [--json pack.json]`
assembles, per rubric axis (`docs/master-plan/rubrics.md`), what an independent re-scorer needs, so the
final per-axis table is reproducible instead of written from memory:

- the `scorecard.json` artifact of the latest `quality-nightly` run (download it with
  `gh run download <run-id> -n scorecard-<sha>`); its commit, timestamp and sha256 head the pack, and
  every metric is listed with its value, ratchet and status;
- every ratchet file in `quality/ratchets/` with its mode, numeric values and the CI run ids cited in
  its comments, so each floor traces to a run;
- every open gap with its reason and planned milestone, flagged when the reason names an owner gate;
- merged PRs per axis from `gh pr list --state merged --json number,title,mergedAt,url --limit 300`,
  matched by keywords in the title (a heuristic: a PR can appear on several axes and some axes have
  no keyword match; the re-scorer still reads the PR before counting it).

The pack records evidence; it does not score. Judgement axes (designer, CRO, recruiter, SRE) stay with
the independent evaluator.

## Dependencies and check-name maintenance

[Dependency policy](../.github/workflows/dependency-policy.yml) remains read-only and manual by
default. It checks trusted policy code from the default branch and does not approve or merge PRs.
A matching title, label or successful CI run alone is not dependency-update authorization.

**Known issue (external, owner action).** Every `Dependency policy` run ends in `startup_failure`
with no job started, and the run page says "likely failed because of a workflow file issue". The
first failure is run 47477023812 (2026-12-05T04:08:31Z); the 597 earlier runs were fine through
2026-11-30, and the workflow file has not changed since 2026-10-17. A probe with the same body and
trigger block under `push` and `pull_request` validated, and the Actions and ruleset settings were
checked, so the file is not the cause. It is not a required check. Owner action: look for a new
banner in Settings, Actions, General, or contact GitHub Support citing run 47914501126.

Keep workflow names unique and reserve `ci-gate` and **Required checks** for the CI workflow. If a future
required context changes, first produce a green new context, then have the authorized owner add it
without an enforcement gap, and only then retire the old requirement or compatibility alias. Never
bypass checks or weaken protections to rename a job. `ci-gate` fails closed on any failed or
cancelled job and on any skipped job its profile expected; **Required checks** mirrors it.
