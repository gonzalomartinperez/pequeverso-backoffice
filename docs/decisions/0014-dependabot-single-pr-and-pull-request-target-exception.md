# ADR 0014: Dependabot single weekly PR and the read-only `pull_request_target` exception

- Status: accepted
- Date: 2026-12-07
- Task: M1.4 (decided with PR #112 and #113), recorded at the M5 documentation sync

## Context and problem statement

Per-dependency pull requests overwhelm a repository with one maintainer. A policy check must also
evaluate Dependabot pull requests, which run with a read-only token and no secrets under the
plain `pull_request` event. The `pull_request_target` event gives the workflow a usable token but
is the classic way to execute untrusted code with privileges; zizmor flags it.

## Considered options

1. One weekly group PR (group-level limit and commit message), checked by `deps-weekly-guard`,
   plus a `pull_request_target` workflow that only reads.
2. Per-dependency PRs with plain `pull_request` checks.
3. No policy workflow; review by hand.

## Decision outcome

Option 1. `.github/workflows/dependency-policy.yml` runs on `pull_request_target`, only for
`dependabot[bot]`, with `permissions: {}` at the top and `contents: read` and
`pull-requests: read` on the single job. It checks out the **default branch** (`develop`) with a sparse
checkout of `scripts/dependabot` and `.nvmrc` and never the pull request head, installs nothing
from the PR and executes nothing from it. It never merges, approves, labels or mutates. The
zizmor `dangerous-triggers` finding carries an inline reason.

### Consequences

- Good: one reviewable PR per week; the policy sees the PR metadata with a token.
- Good: the exception is narrow and verifiable by reading one file.
- Bad: the policy trusts whatever the default branch (`develop`) holds, so a change to it is a
  security-sensitive review. The 2026-12-05 audit observed the workflow ending in `startup_failure`
  on pull requests. Lane A's investigation placed the cause outside the workflow file (first failure
  2026-12-05, run 47477023812, after 597 earlier runs, file unchanged since 2026-10-17); the workflow
  is not a required check.

### Confirmation

`tests/unit/dependabot-policy.test.ts` covers the policy code and
`tests/unit/adr-confirmations.test.ts` reads the workflow and fails if it checks out the PR head,
runs a PR-controlled script, widens its permissions or loses the zizmor reason.
