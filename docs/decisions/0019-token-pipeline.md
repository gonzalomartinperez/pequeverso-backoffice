# ADR 0019: Token pipeline: DTCG packs and an owned generator (spike M5.1)

- Status: accepted
- Date: 2026-12-05
- Task: M5.1 (roadmap), design playbook section 5

## Context

M5 needs one token source for light and dark themes, a contract that fails on low contrast or a
missing key, and a structure pack that both backoffices can share byte for byte. The playbook
named Style Dictionary v5 or Terrazzo, decided by a spike.

## Decision

- Two DTCG packs live in `src/shared/tokens/`: `structure.tokens.json` (type, space, radius, z-index,
  motion, density) and `atelier.tokens.json` (`ref` ramps and the `sys.light` / `sys.dark` mapping).
- `scripts/build-tokens.ts` (about 90 lines, no dependency) generates `theme.css`. The packs use only
  `color`, `dimension`, `duration`, `number` and `cubicBezier` leaves and the output is one file, so
  Style Dictionary and Terrazzo would add a dependency and a config without removing code. The
  packs stay tool-agnostic: a later switch rewrites only the generator.
- `scripts/check-tokens.ts` is the contrast authority: identical keys in both themes, text at 7:1
  (muted and links 4.5:1), rings, control lines and chart marks at 3:1, status text on soft fills,
  colour-vision simulation (Machado 2009) with a minimum OKLab distance between chart series, and
  `theme.css` equal to the generated output. `scripts/check-literals.ts` rejects colour and
  arbitrary size literals in `src/` with a shrink-only allow-list.
- New semantic names use the `--sys-*` prefix, so they coexist with the current roles. Views move to
  them one by one during M5.3 to M5.6; the old roles are deleted when the last consumer moves.

## Consequences

- Measured floor: in the dark pack the turquoise and pink series differ by 0.047 under
  deuteranopia, so the minimum distance is 0.045. Charts always pair colour with a glyph and a
  label, so colour is never the only channel.
- No new runtime dependency; `npm run tokens:build` after editing a pack, `npm run tokens:check` in `npm run check`.
