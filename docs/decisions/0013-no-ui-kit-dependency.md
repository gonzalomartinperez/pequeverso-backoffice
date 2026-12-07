# ADR 0013: No UI kit dependency

- Status: accepted
- Date: 2026-12-07
- Task: M5.1 (kit core), recorded at the M5 documentation sync

## Context and problem statement

The redesign needs dialogs, sheets, menus, tabs, a command palette and form controls with the
accessibility behaviour of a mature library. Headless libraries (Radix, Base UI, React Aria,
Headless UI) and styled kits (shadcn/ui as a dependency, MUI, Chakra) would supply them. The
kit is also exported to the sibling backoffice (`kit.lock.json`, `sync-kit.ts`).

## Decision drivers

- A small, auditable dependency surface (`docs/dependencies.md`, supply-chain policy).
- The kit is shared with a sibling repository as owned source, not as a package.
- Native platform primitives now cover most needs: `<dialog>`, the Popover API, `inert`,
  `aria-*` attributes.
- Bundle budget per route (`quality/ratchets/bundle.json`).

## Considered options

1. Owned kit on native elements (`<dialog>`, Popover) and small owned hooks.
2. A headless library under owned styling.
3. A complete styled kit.

## Decision outcome

Option 1. `src/shared/kit/` implements dialog, sheet, menu, tabs and the rest on native elements
and owned hooks, each with state tests (`tests/unit/kit.test.ts`, `tests/kit/` interactions, and
axe in both themes). `package.json` carries only `class-variance-authority`, `clsx`,
`tailwind-merge` and `lucide-react` for styling and icons.

### Consequences

- Good: no UI-library upgrade stream or advisory surface; the kit travels as source.
- Good: smaller route bundles than a headless library would add.
- Bad: the team owns focus handling, keyboard behaviour and their regressions; the kit
  interaction suite and the axe checks are the mitigation.

### Confirmation

`tests/unit/adr-confirmations.test.ts` fails if `package.json` gains a known UI-kit or headless
dependency. `tests/unit/kit.test.ts` and `npm run test:kit` exercise the native-element
components.
