// The visual baseline matrix (M5.9): which screens are captured, in which theme, at which width
// and in which data state. Pure data so the spec, the stack script and the manifest unit test
// (tests/unit/visual-manifest.test.ts) all read the same list. A baseline exists for exactly
// the names `expectedBaselines()` returns; nothing else may live in the baseline folder.

/** Baselines are committed (flip in the PR that adds the PNGs). Until then the matrix is skipped. */
export const BASELINES_COMMITTED = false;

/** One instant for the whole run: the server, the fake IdP, the mock API and the page share it. */
export const FROZEN_NOW = "2027-01-15T12:00:00.000Z";

export const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];

export const VIEWPORTS = [
  { id: "320", width: 320, height: 640 },
  { id: "768", width: 768, height: 1024 },
  { id: "1280", width: 1280, height: 800 },
] as const;
export type ViewportId = (typeof VIEWPORTS)[number]["id"];

/** Mock ops API variants (scripts/mock-ops.ts `/__variant`). `full` is the reference reading. */
export type Variant = "full" | "runs-rich" | "missing" | "down" | "slow";

export const ROUTES = [
  { id: "ingresar", path: "/ingresar", owner: false },
  { id: "resumen", path: "/panel", owner: true },
  { id: "ejecuciones", path: "/panel/ejecuciones", owner: true },
  {
    id: "ejecucion",
    path: "/panel/ejecuciones/269e0d37f2a74de4",
    owner: true,
    variant: "runs-rich",
  },
  { id: "consumo", path: "/panel/consumo", owner: true },
  { id: "analitica", path: "/panel/analitica", owner: true },
  { id: "catalogo", path: "/panel/catalogo", owner: true },
  { id: "accesos", path: "/panel/accesos", owner: true },
  { id: "actividad", path: "/panel/accesos/auditoria", owner: true },
  { id: "cuenta", path: "/panel/cuenta", owner: true },
] as const satisfies readonly {
  id: string;
  path: string;
  owner: boolean;
  variant?: Variant;
}[];
export type RouteId = (typeof ROUTES)[number]["id"];

/**
 * Data states of the screens that read the operations API, captured in both themes at the
 * narrowest and widest width. `empty` is the reading with no usable data, `error` an unreachable
 * API and `loading` a summary held back for three seconds (the `slow` variant).
 */
export const STATES = [
  { id: "empty", variant: "missing" },
  { id: "error", variant: "down" },
  { id: "loading", variant: "slow" },
] as const;
type StateId = (typeof STATES)[number]["id"];

export const STATE_ROUTES: readonly RouteId[] = ["resumen", "ejecuciones", "consumo"];
export const STATE_VIEWPORTS: readonly ViewportId[] = ["320", "1280"];

/** The sign-in page also has a refused-identity state (no ops data involved). */
const SIGN_IN_ERROR = { route: "ingresar", path: "/ingresar?error=unable_to_create_user" };

export type Shot = {
  /** Baseline name without extension. */
  name: string;
  route: RouteId;
  path: string;
  owner: boolean;
  theme: Theme;
  viewport: (typeof VIEWPORTS)[number];
  variant: Variant;
  state: StateId | "error-identity" | "loaded";
};

export function shots(): Shot[] {
  const list: Shot[] = [];
  for (const route of ROUTES)
    for (const theme of THEMES)
      for (const viewport of VIEWPORTS)
        list.push({
          name: `${route.id}-${theme}-${viewport.id}`,
          route: route.id,
          path: route.path,
          owner: route.owner,
          theme,
          viewport,
          variant: "variant" in route ? route.variant : "full",
          state: "loaded",
        });
  for (const route of ROUTES.filter((r) => STATE_ROUTES.includes(r.id)))
    for (const state of STATES)
      for (const theme of THEMES)
        for (const viewport of VIEWPORTS.filter((v) => STATE_VIEWPORTS.includes(v.id)))
          list.push({
            name: `${route.id}-${state.id}-${theme}-${viewport.id}`,
            route: route.id,
            path: route.path,
            owner: route.owner,
            theme,
            viewport,
            variant: state.variant,
            state: state.id,
          });
  for (const theme of THEMES)
    for (const viewport of VIEWPORTS.filter((v) => STATE_VIEWPORTS.includes(v.id)))
      list.push({
        name: `ingresar-error-${theme}-${viewport.id}`,
        route: "ingresar",
        path: SIGN_IN_ERROR.path,
        owner: false,
        theme,
        viewport,
        variant: "full",
        state: "error-identity",
      });
  return list;
}

/** Baseline file names (with extension) the matrix owns. */
export function expectedBaselines(): string[] {
  return shots().map((shot) => `${shot.name}.png`);
}
