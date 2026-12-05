# Design system

The backoffice belongs to Pequeverso, so it uses the store's identity — cream paper, navy ink,
teal accents, Fraunces for headings, Nunito Sans for reading — tuned for dense operational
reading. Status uses teal, navy and gold. Coral appears in one role only: the `danger` text and
icon colour (coral-hover in light, soft coral in dark) for failures and errors. Purchase and price
coral stays a retained commerce token that the backoffice does not use. The M5 Atelier palette
replaces this borrowed danger hue (audit A-P2-2). The portfolio assistant shares engineering principles with
this repository, not its visual identity.

**Token packs (M5.1):** `src/shared/tokens/{structure,atelier}.tokens.json` generate `theme.css` with the `--sys-*` semantic set for both themes ([ADR 0019](decisions/0019-token-pipeline.md)); `npm run tokens:check` enforces contrast and colour-vision rules. The roles below are migrated to it view by view in M5.

**Single source of truth:** `src/app/globals.css`. Components use semantic Tailwind utilities
(`bg-surface`, `text-ink`, `text-copy`, …) and never raw brand values or hex codes.

## Layers

1. **Raw brand values** `--pv-*` — copied from the storefront (`pequeverso` develop `7ae5987`,
   `src/app/globals.css`), including its contrast measurements.
2. **Semantic roles** — defined for `light` (default, the storefront's only theme) and `dark` (the
   storefront's night-sky bands extended into a full reading theme).
3. **Tailwind theme** — `@theme inline` maps roles to utilities.

Theme mechanism: `<html data-theme="system|light|dark" data-density="comfortable|compact">`,
rendered by the root layout from the `pv_theme` and `pv_density` cookies, so the first byte already
has them and there is no pre-paint script. `system` (the default) resolves in CSS through
`prefers-color-scheme` (a generated `@media` block in `theme.css` and its legacy twin in
`globals.css`). The user menu in the shell sets them. Both themes are covered by the browser suite
(axe and screenshots).

## Colour roles

| Role (utility) | Light | Dark | Use |
|---|---|---|---|
| `surface` | cream `#fffaf2` | navy night | Page and dashboard ground |
| `surface-raised` | white | raised navy | Cards, access forms, disclosures |
| `surface-sunken` | sky `#e8f3ff` | sunken navy | Wells, table headers, image placeholders |
| `surface-user` / `on-user` | navy / white | turquoise / ink | Retained storefront token; unused by the backoffice |
| `ink` | `#0b1f3a` | white | Headings, strong text |
| `copy` | `#425267` (7.7:1 on cream) | white 86 % | Reading text |
| `muted` | `#5d6b80` (5.2:1 on cream) | white 68 % | Notes, hints |
| `action` / `on-action` | navy / white | turquoise / ink | Sign-in, invitations, primary operations actions |
| `purchase` / `on-purchase` | coral `#c64035` / white (5.0:1) | same | Retained commerce token; unused by the backoffice |
| `amount` | coral | soft coral | Retained commerce token; unused by the backoffice |
| `link` | teal text `#005e5b` | turquoise | Inline links |
| `icon` | teal `#007d79` | turquoise | Decorative icons |
| `chip` / `on-chip` | mint / navy | white 9 % / white | Role and status badges |
| `notice` / `danger-surface` / `danger` | lemon; rose / coral-hover | tinted; coral 18 % / soft coral | Notices; failures |
| `line`, `line-strong` | navy 14 % / 28 % | white 12 % / 26 % | Borders |
| `ring` | navy | turquoise | Focus outline (3 px, offset 2 px) |

Automated axe scans pass on the backoffice pages in both themes ([verification.md](explanation/history/verification-2026-10.md));
that is not a full contrast audit of every state. Chart marks use the `--sys-viz-*` series and status tokens (the `--chart-*` roles were removed in M5.7), always with a pattern and a glyph, and never use coral.

## Typography

| Utility | Size / line height | Family and weight | Use |
|---|---|---|---|
| `text-display` | 26→36 px / 1.1 | Fraunces 700 | Reserved (not used in the panel) |
| `text-heading` | 22 px / 1.2 | Fraunces 700 | Page headings |
| `text-title` | 17 px / 1.3 | Fraunces 700 | Section titles |
| `text-price` | 22 px / 1.1 | Fraunces 700, `amount` colour | Retained storefront size; unused by the backoffice |
| `text-body` | 16 px / 1.6 | Nunito Sans 500 | Reading text and inputs (16 px avoids iOS zoom on focus) |
| `text-small` | 14 px / 1.5 | Nunito Sans | Buttons, summaries |
| `text-tiny` | 13 px / 1.45 | Nunito Sans | Labels (uppercase + tracking for section labels), hints |

Fonts are self-hosted variable woff2 (OFL) with metric-matched fallbacks and preloaded; there is no
request to Google Fonts. Reading width is capped at `max-w-measure` (42 rem).

**Naming rule:** font-size and colour token names must never collide (`text-body` is a size, the
reading colour is `text-copy`; `text-price` is a size, the price colour is `text-amount`), and every
custom size is registered in `src/shared/lib/cn.ts` so `tailwind-merge` does not drop colours.

## Spacing, radius, elevation, icons

- Spacing: Tailwind's 4 px scale. Dashboard sections use 24 px gaps; page gutters are 16 px (24 px from `sm`).
- Radius: `sm` 4, `chip` 6, `md` 12 (callouts, disclosures, tables), `lg` 20 (cards),
  `xl` 28 (retained storefront token), `pill` (every button and chip, as on the storefront).
- Elevation: navy-tinted `shadow-sm` (cards) and `shadow-md` (dialogs); commerce elevation tokens
  are retained and unused.
- Icons: lucide, 20 px in buttons (`[&_svg]:size-5`), 16 px in small buttons and inline labels,
  14 px next to link text; always `aria-hidden`, never the only label.
- Touch targets: ≥ 44 px (`sm` buttons are 44 px tall; header icon buttons 44 px).

## Components (`src/shared/ui`, owned shadcn-style primitives)

| Component | Variants | Notes |
|---|---|---|
| `Button` / `LinkButton` | `action`, `outline`, `ghost`, `chip`, `link` (+ `purchase`, unused here) × `sm`, `md`, `icon`, `icon-sm` | CVA; links stay `<a>` |
| `Badge` | `chip`, `quiet`, `notice` | Catalog status, freshness |
| `Callout` | `info`, `notice`, `danger` | Status messages; caller chooses `role` |
| `Section`, `Facts`, `TableRegion` | — | Labelled dashboard regions, term/value lists that show "No disponible", keyboard-scrollable tables |
| `BrandMark` | sizes 24/32/40/56 | Isotipo |

Feature components: `Dashboard` (server component; availability, service, catalog, budget with a
native `<meter>`, runs per window, daily table and owned SVG column charts from two days, recent runs),
`ColumnChart` and `Heatmap` (`src/shared/ui/charts`, server components, no client JavaScript; each has a
"Ver como tabla" data twin, [ADR 0012](decisions/0012-owned-svg-charts.md)), `SignInPanel` (buttons disabled until hydrated), `InviteForm` (one-time link with copy
feedback bound to that link and the secret warning), `ConfirmDialog` (kit `Dialog`; optional
type-to-confirm of an e-mail; Escape cancels, focus returns to the trigger or, after success, to the
section heading), `MemberRow` and `InvitationRow` (stack under 640 px of container width, so a long
e-mail wraps only when it must) inside `AccessCard` fieldset cards. The pure rules (who cannot be
removed, hours left, the typed text) live in `access-model.ts` and `removalBlock`.
Deviation from playbook 10.6: owner-only routes redirect viewers to `/panel`; a typed Forbidden
state needs Next's experimental `authInterrupts`, parked (recorded for `progress.md`, which the
coordinating session updates).

## App shell (M5.2, PR 1 and 2)

`src/features/auth/presentation/shell/` renders every page under `/panel` (sign-in and invitation
keep the plain `BackofficeFrame`). Spec: [design playbook](master-plan/design-playbook.md) section 4.

| Part | Behaviour |
|---|---|
| Status strip | 32 px, sticky, one row: environment, then live, synthetic or unavailable data. Synthetic data flips it to the warning tone with an icon and "Datos sintéticos, no son telemetría de producción" (`data-testid="synthetic-banner"` stays on that text; under 640 px a short visible form shows, the full sentence stays in the accessible name and `title`). No read time: a layout survives client navigation, so it would go stale. It streams behind `Suspense` with the same height; `readOperations` is memoized per request so a page that reads the summary shares the fetch |
| Sidebar | 232 px, six destinations (Accesos owner-only), lucide icons 18 px at stroke 1.75, current item with the bookmark notch and `aria-current="page"`; collapses to a 56 px rail with tooltips (cookie `pv_nav`); footer shows the environment and the build version |
| Topbar | 48 px (56 px under 640 px): breadcrumbs (last crumb not a link), user menu (kit `Menu`: initial avatar, role badge, identity header, theme and density groups, Cuenta, Salir; time zone joins when the timestamp formatters consume it). The palette trigger (kit button, visible name "Buscar", `Ctrl K` / `⌘K` hint hidden on touch) sits before the user menu |
| Tablet and phone | Under 1024 px the sidebar is a drawer (kit `Dialog` with `side`): native `<dialog>`, Escape closes, focus returns to the menu button |
| Landmarks | Skip link first, `header`, `nav aria-label="Principal"`, `main#contenido`; `scroll-padding-top` equals strip plus topbar; gutters honour the safe-area insets |

Theme and density apply to the root element at once and roll back if saving fails; the rail does the same. Sizes live in `globals.css` in rem (`--shell-strip`, `--shell-topbar`, `--shell-sidebar`, `--shell-rail`,
`--shell-icon`). Preferences are cookies (`src/shared/lib/preferences.ts`: a closed table of
names and values) written by `POST /panel/preferences` (same-origin and JSON only, actor re-read,
HttpOnly, SameSite=Lax, Secure on https); an invalid cookie reads as the default. The kit `Menu`
gained `checked` items (`menuitemradio`) and `Tooltip` a `side`.

### Command palette and shortcuts (M5.2, PR 2)

Code: `command-palette.tsx` (UI), `command-model.ts` (registry by role, fuzzy filter, combobox keys),
`shortcut-model.ts` (key state machine, matcher, help table), `use-shell-shortcuts.tsx` (one
document `keydown` listener) and `shortcuts-help.tsx`. The models are pure `.ts` with unit tests;
the `.tsx` files only render and wire. Strings live in `es.shell` (`palette`, `commands`, `shortcuts`).

- **Palette:** kit `Dialog` (native modal `<dialog>`, Escape closes, focus returns to the opener, or to
  the trigger when `/` opened it from the page body) around an owned ARIA 1.2 combobox: the input
  keeps focus (`role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`), the
  list is a `listbox` of `option`s in two labelled groups (Ir a, Acciones), a polite status says the
  result count or "Sin resultados". Arrows wrap, Enter runs, a click runs (the press does not take focus from the input, and only a keyboard move scrolls the list). The body mounts on open,
  so each opening starts empty. Matching ignores case and accents; every word must match; a prefix
  ranks above a word start, a substring, an alias and three or more letters in order. No animation of its own.
- **Registry:** destinations come from the sidebar's role filter (Accesos never exists for a viewer);
  actions are theme (3), density (2), expand or collapse the sidebar, refresh (`router.refresh()`; "Datos actualizados" is announced politely when the route has
  rendered and clears after 4 s) and the shortcuts list. Seams, not
  built because the data is not available to the shell without a new endpoint: copy the build version
  (it renders only in the server footer slot) and find a run by id prefix (the runs list belongs to
  Ejecuciones). Conversation content is never searched.
- **Shortcuts:** `Ctrl/Cmd+K` and `/` open the palette; `g` then `r e c a k s` (Resumen, Ejecuciones,
  Consumo, Actividad, Catálogo, Accesos for the owner) within 1.2 s; `[` collapses the sidebar rail
  (below 1024 px, where there is no rail, it opens the drawer); `t` cycles the theme; `d` flips the
  density; `r` refreshes; `?` opens the help dialog. A wrong second key cancels the sequence.
  Single keys are off while typing in an input, textarea, select or contenteditable, with
  Ctrl, Cmd or Alt held (AltGraph does not count: `[` is AltGr+key on Spanish layouts), during IME
  composition (`isComposing`, `Process` and Safari's keyCode 229), on key repeat, and while any dialog
  or menu is open; only `Ctrl/Cmd+K` works while typing (it toggles the palette, and yields to any
  other dialog). A key press that another handler already prevented also drops a pending `g`.
- **Turning single keys off (WCAG 2.1.4):** the preference "Atajos de una tecla" (cookie `pv_keys`,
  `on` by default, same closed table and `POST /panel/preferences` as theme and density) is a radio
  group in the user menu and a switch in the help dialog. Off leaves only `Ctrl/Cmd+K`; the help is then
  reached through the palette.
- **WCAG:** 2.1.4 each shortcut has a visible control (sidebar links, rail button, user menu for
  theme and density, palette trigger, and the palette's own commands for refresh and help); 3.2.6 the
  only help entry is the one "Atajos de teclado" dialog, reached by `?` or the palette; 2.5.3 the trigger's
  accessible name is its visible text; no animation beyond the dialog's own, so reduced motion needs
  no special case.

## Motion

Only state changes animate (150 ms colour/opacity transitions); charts render without animation.
`prefers-reduced-motion: reduce` collapses all durations.

## Layout rules

- Content max width 72rem with 16px gutters (24 px from `sm`). Four current summary indicators lead the dashboard; daily analytics span the full width with budget/catalog in a two-column desktop grid below, while technical diagnostics use a native disclosure. Explicit zero-minimum base tracks keep enlarged text readable; wide tables scroll in their existing keyboard-focusable regions.
- Shell: see the section above. Long words in facts and native summaries can wrap; no content is hidden to mask page overflow.
- Long values (e-mails, revisions, ids) wrap (`overflow-wrap: anywhere`); inside tables, e-mails
  use `overflow-wrap: break-word`, so they break only when one alone is wider than the column. Wide
  tables scroll horizontally inside a focusable, positioned region (`TableRegion`) whose
  `scroll-cue` shades the edge that hides more columns.
- Touch targets ≥ 44 px.

## Copy lint

UI copy uses neutral Latin American Spanish with "tú". `quality/copy/voseo-denylist.json`
contains whole-word voseo forms and regionalisms, matched case-insensitively with Unicode
accents. The scanner checks string literals, template segments and JSX text in `src/**/*.ts`
and `src/**/*.tsx`, excluding tests, comments and module specifiers. All literals are
conservative copy candidates; this scaffolding does not infer whether a string is Spanish.

`quality/copy/voseo-baseline.json` records existing matches by file and word with counts,
so line changes do not churn it. Even context-dependent words such as "dale" and "plata"
go through this baseline. New matches fail; stale entries or counts also fail. The baseline
only shrinks during normal maintenance.

- Run `npm run copy:check` (or `node scripts/copy-lint.ts`); the full `npm run check` includes it.
- After removing matches, run `node scripts/copy-lint.ts --write-baseline` to remove entries
  or lower counts. It refuses additions to an existing baseline.
- The same command creates an absent baseline. Explicit initialization or reinitialization
  with additions requires `node scripts/copy-lint.ts --write-baseline --init`; review those
  changes carefully.
