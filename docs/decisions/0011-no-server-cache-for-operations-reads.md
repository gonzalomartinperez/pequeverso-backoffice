# ADR 0011: No server cache for operations reads

- Status: accepted
- Date: 2026-12-07
- Task: M5 documentation sync (records a decision taken in M4.1 and referenced by ADR 0010)

## Context and problem statement

Every panel page reads the API's private operations summary, optionally the private telemetry,
and the analytics aggregates. Next.js can cache such reads (`use cache`, `unstable_cache`, fetch
revalidation) and share them between requests. The backoffice has one owner and a handful of
invited operators, and its job is to answer "is the assistant healthy right now, and what has it
cost". Should the reads be cached on the server?

## Decision drivers

- A stale reading shown as current is a wrong answer to the product's main question.
- The reading is requested per user and per request behind a role check; a shared cache would
  have to be proven tenant-agnostic to be safe.
- One or two concurrent users: there is no load to absorb.

## Considered options

1. No server cache: every request fetches with `cache: "no-store"`; the only memo is per request
   (`readOperations` is shared between the status strip and the page of one request).
2. Short revalidation window (seconds) shared across requests.
3. `use cache` with tags invalidated by a timer.

## Decision outcome

Option 1. Freshness is the product; there is nothing to protect against a load that does not
exist. The per-request memo avoids a second API call inside one render, which is not a cache
across requests or users.

### Consequences

- Good: a reading is never older than its request; "No disponible" and the generated-at stamp are
  honest without cache-age caveats.
- Good: no cache key that could leak one role's view into another.
- Bad: every navigation costs an API call; acceptable at this scale and bounded by the 4 s adapter
  timeout. Revisit only with tenant-agnostic data and a measured need.

### Confirmation

`tests/unit/container.test.ts` ("reads operations fresh per call through the HTTP adapter") and
`tests/unit/adr-confirmations.test.ts`, which fails if `src/` gains `use cache`, `unstable_cache` or
a `revalidate` option, or if an HTTP read adapter stops sending `cache: "no-store"`.
