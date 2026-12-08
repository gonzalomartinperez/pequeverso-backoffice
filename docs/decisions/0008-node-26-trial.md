# ADR 008 — Node 26 LTS trial before flipping the runtime

**Status:** accepted, decision deferred (2026-12-07; originally due 2026-11-28). Re-decide after the 2027-01-01 runner reset. Master-plan reference: ADR-0019, task M1.6.

**Context.** Owner decision DR-10 moves the backoffices to Node 26 LTS after two weeks of dual CI.
The runtime today is Node 24 (`.nvmrc` 24.22.0, `engines` `>=24 <25`, `node:24` build image and
`distroless/nodejs24` runtime image). Node 24 is supported until 2028-04-30, so staying is safe.

**Decision (trial).** The advisory workflow [Node LTS trial](../../.github/workflows/node-matrix.yml)
runs type checking, the unit suite and the production build on Node 24 and Node 26 for every pull
request into `develop` and every push to `develop`. The Node 24 leg is the pinned `.nvmrc` patch.
There is no schedule (OD-75: no daily scheduled failure e-mails; a red PR or push run still notifies
per the Actions e-mail setting). It is not a required context and is not part of **Required checks**.
Nothing else changes during the trial.

**Decision rule (2026-11-28).** The trial measures type checking, unit tests and the production
build. Flip only if (1) at least one Node 26 run on a `develop` head after 2026-11-14 is green and
every Node 26 run of the window is green or its failure has a recorded non-runtime cause, and (2) the
flip PR itself passes the full suite on Node 26: lint, database tests, the browser suite and the
image smoke (the trial does not run those). The flip changes together, in one PR: `.nvmrc`,
`engines`, `@types/node`, both Dockerfile base images, the Dependabot `node` ignore rule, this
workflow's pinned leg, and the Node version text in `README.md`, `CONTRIBUTING.md`, `AGENTS.md` and
`docs/reference/runtime-baseline.md`. Otherwise stay on Node 24 and record why. Either way, this ADR is updated to
accepted with the evidence (run links) and the trial workflow is removed or reduced to the chosen
line.

**Consequences.** Extra CI minutes on a public repository (free). Upstream regressions are seen
only when a pull request or push runs.

## Update 2026-12-07: decision deferred

**Decision.** Stay on Node 24 LTS for now. The owner approved the deferral (recorded here from the
orchestrating session's relay of that decision; correct this paragraph if the wording differs). The
trial job stays advisory ("warn"): it is not a required context and not part of **Required checks**,
and nothing in the runtime, images or documentation moves to Node 26. The decision is re-taken after
the 2027-01-01 runner reset, with the rule above unchanged.

**Why.** The 2026-11-28 date passed without a decision-grade Node 26 run and without the flip PR
passing the full suite on Node 26, which the trial does not run (lint, database tests, browser suite,
image smoke). The owner chose to wait for the 2027-01-01 runner reset instead of taking the decision
on partial evidence. Node 24 is supported until 2028-04-30, so waiting has no security cost.

**Evidence still needed at the re-decision.** A green Node 26 run of the trial on a `develop` head
and a flip PR that passes the full suite on Node 26, as in the decision rule above. No run links are
recorded yet because no decision-grade run exists.

**Consequences of the deferral.** The trial workflow keeps running on every pull request and `develop`
push and keeps consuming runner time; if that time is needed, the workflow may be made manual-only
(`workflow_dispatch`) without changing this decision.
