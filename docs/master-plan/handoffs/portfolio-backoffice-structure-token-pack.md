# Handoff: shared structure token pack for the portfolio backoffice

- From: `pequeverso-backoffice` (roadmap M5.1)
- To: `portfolio-backoffice` lead
- Date: 2026-12-05
- Kind: offer. Nothing here is required, and no pull request was opened in the sibling.

## Why no kit pull request

The roadmap asks for the kit to be upstreamed to `portfolio-backoffice`. The sibling's own
decisions rule out the kit as written: it uses CSS Modules and owned primitives, with no Tailwind,
no CVA and no icon package (its `docs/design-system.md` and `docs/master-plan/research/dependencies.md`).
The kit in this repository is Tailwind 4 plus CVA. Copying it would add a second styling
convention, so the decision belongs to the sibling lead (an ADR there), not to this repository.

## What can be shared as is

| Artifact | Why it is tool-agnostic |
| --- | --- |
| `src/shared/tokens/structure.tokens.json` | DTCG 2025.10: type, space, radius, z-index, motion and density scales |
| `scripts/token-color.ts`, `scripts/check-tokens.ts`, `scripts/build-tokens.ts` | No dependencies. The generator emits plain CSS custom properties (`--sys-*`); the Tailwind block is a separate function that a CSS Modules repository can drop |
| `docs/decisions/0019-token-pipeline.md` | The contrast, colour-vision and key-parity rules |
| Behaviour specs in `tests/unit/kit.test.ts` | Roving focus, tab fallback, dialog, menu, tooltip and toast contracts: the same rules apply to CSS Modules components |

`node scripts/sync-kit.ts --export <dir>` copies the kit files and `kit.lock.json` for anyone who
decides to adopt the Tailwind kit. Kit change to note when re-exporting: `Dialog` gained an optional
`className` (merged last, used for the 480 px peek sheet), so its hash in `kit.lock.json` changed.

## What the sibling would write itself

`atelier.tokens.json` (its own palette, the `--ref-*` ramps and the light and dark mapping), and its
components in CSS Modules reading `--sys-*`. The identity test in the roadmap (M5.9) then compares
structure tokens only, not component markup.

## Request

When the sibling reaches M5, decide whether to adopt `structure.tokens.json` and the checker.
Until then this repository treats the kit as canonical for itself and does not depend on a sibling
pull request.

## Update (M5.2 PR 2)

The kit `Dialog` gained an optional `initialFocus` prop (a control that takes focus on open, used by
the command palette's search field), so the `kit.lock.json` hash of `src/shared/kit/` changed.
No upstream kit pull request is needed for it.

The kit `Tabs` root now carries `data-ready` (set in an effect once its handlers are attached) so browser
tests can wait on hydration; its `kit.lock.json` hash changed. Re-export with `sync-kit.ts --export`.

## Update (route states and motion range)

`structure.tokens.json` motion changed: `fast` 120 ms to 150 ms and `slow` 320 ms to 300 ms, so every
duration sits in 150-300 ms (`base` stays 200 ms). If the sibling adopts the pack it should take this
version; if it already copied the earlier file it needs the same two values to stay byte-identical.
`scripts/check-literals.ts` now also lints motion durations (an offer, same as the checker above).
No change was made in the sibling.

## Update (legacy primitives retired)

New kit files for anyone re-exporting with `sync-kit.ts --export`: `Callout` (info, warn, critical on the
`sys-*` roles), `Badge`, and `button-styles.ts` (the button class recipe in a plain module, so a server
component can style a link as a button; `button.tsx` is a client module). Already noted above and still
current: `Dialog` `className` and `initialFocus`, and `Tabs` `data-ready`. The `kit.lock.json` hash changed
for each. Nothing else is required of the sibling.
