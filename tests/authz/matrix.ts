// Committed authorization matrix. The single source of permissions is `can()` in
// src/features/auth/domain/access.ts: expectations per role are derived from it, never restated.
// `scripts/authz-surface.ts` enumerates the real surface and tests/authz/check.ts compares it with
// this list, so adding a server action, route handler or page means adding a row here (and its
// coverage). Layouts do not gate their children in Next.js: every page carries its own guard.
import { type Action, can, type Role } from "../../src/features/auth/domain/access.ts";

/** Who may call it: a permission from the policy, or a non-session mechanism named explicitly. */
export type Guard = Action | "public" | "better-auth" | "bearer-token";
export type Caller = Role | "anonymous";
export type Outcome =
  | "allowed"
  | "redirect:/ingresar"
  | "redirect:/panel"
  | "delegated:better-auth"
  | "token-required";

/** A test that must mention `needle` (a path or export name of the row), or no test beyond the static check. */
type Covers = { file: string; needle: string } | "static-only";

export type Row = { id: string; guard: Guard; covers: Covers };

const AUTHZ = "tests/integration/authz-matrix.test.ts";
const AUTH = "tests/integration/auth.test.ts";
const browser = (area: string) => `tests/browser/${area}.spec.ts`;
const SMOKE = "scripts/smoke-postgres.sh";
const accesos = "action:src/app/panel/accesos/actions.ts#";

/**
 * Mutating entries (every server action, every non-GET route handler) that may run without a
 * session guard or Better Auth, each with its reason. Empty: target-state rule 9 (M4.2) allows
 * public or bearer access only for reads (health probes, the invitation landing, metrics).
 */
export const PUBLIC_MUTATIONS: Readonly<Record<string, string>> = {};

export const MATRIX: readonly Row[] = [
  {
    id: `${accesos}inviteAction`,
    guard: "manage_access",
    covers: { file: AUTHZ, needle: "inviteAction" },
  },
  {
    id: `${accesos}removeMemberAction`,
    guard: "manage_access",
    covers: { file: AUTHZ, needle: "removeMemberAction" },
  },
  {
    id: `${accesos}revokeInvitationAction`,
    guard: "manage_access",
    covers: { file: AUTHZ, needle: "revokeInvitationAction" },
  },
  {
    id: `${accesos}revokeSessionAction`,
    guard: "read_operations",
    covers: { file: AUTHZ, needle: "revokeSessionAction" },
  },
  {
    id: `${accesos}revokeOtherSessionsAction`,
    guard: "read_operations",
    covers: { file: AUTHZ, needle: "revokeOtherSessionsAction" },
  },
  {
    id: "route:src/app/panel/accesos/auditoria/export/route.ts#GET",
    guard: "manage_access",
    covers: { file: browser("auditoria"), needle: "/panel/accesos/auditoria/export" },
  },
  {
    id: "route:src/app/panel/preferences/route.ts#POST",
    guard: "read_operations",
    covers: { file: browser("shell"), needle: "/panel/preferences" },
  },
  {
    id: "route:src/app/api/auth/[...all]/route.ts#GET",
    guard: "better-auth",
    covers: { file: AUTH, needle: "/api/auth" },
  },
  {
    id: "route:src/app/api/auth/[...all]/route.ts#POST",
    guard: "better-auth",
    covers: { file: AUTH, needle: "/api/auth" },
  },
  {
    id: "route:src/app/healthz/route.ts#GET",
    guard: "public",
    covers: { file: SMOKE, needle: "healthz" },
  },
  {
    id: "route:src/app/readyz/route.ts#GET",
    guard: "public",
    covers: { file: SMOKE, needle: "readyz" },
  },
  {
    id: "route:src/app/invitacion/[token]/route.ts#GET",
    guard: "public",
    covers: { file: browser("invitation"), needle: "/invitacion/" },
  },
  {
    id: "route:src/app/internal/v1/ops/metrics/route.ts#GET",
    guard: "bearer-token",
    covers: { file: browser("operations"), needle: "/internal/v1/ops/metrics" },
  },
  {
    id: "proxy:src/proxy.ts#proxy",
    guard: "public",
    covers: { file: browser("sign-in"), needle: "content-security-policy" },
  },
  { id: "page:src/app/layout.tsx#default", guard: "public", covers: "static-only" },
  { id: "page:src/app/page.tsx#default", guard: "public", covers: "static-only" },
  {
    // Dev-only kit (`page.dev.tsx`): not built in production; the 404 and the manifest are tested.
    id: "page:src/app/%5F%5Fkit/page.dev.tsx#default",
    guard: "public",
    covers: { file: browser("sign-in"), needle: "/__kit" },
  },
  {
    id: "page:src/app/ingresar/page.tsx#default",
    guard: "public",
    covers: { file: browser("sign-in"), needle: '"/ingresar"' },
  },
  {
    id: "page:src/app/panel/layout.tsx#default",
    guard: "read_operations",
    covers: { file: browser("navigation"), needle: '"/panel"' },
  },
  {
    id: "page:src/app/panel/page.tsx#default",
    guard: "read_operations",
    covers: { file: browser("navigation"), needle: '"/panel"' },
  },
  {
    // Route states render inside the guarded panel layout and read no data of their own.
    id: "page:src/app/panel/loading.tsx#default",
    guard: "public",
    covers: "static-only",
  },
  { id: "page:src/app/panel/error.tsx#default", guard: "public", covers: "static-only" },
  { id: "page:src/app/panel/not-found.tsx#default", guard: "public", covers: "static-only" },
  {
    id: "page:src/app/panel/[...rest]/page.tsx#default",
    guard: "read_operations",
    covers: { file: browser("route-states"), needle: "/panel/no-existe" },
  },
  {
    id: "page:src/app/panel/ejecuciones/page.tsx#default",
    guard: "read_operations",
    covers: { file: browser("operations"), needle: "/panel/ejecuciones" },
  },
  {
    id: "page:src/app/panel/ejecuciones/[id]/page.tsx#default",
    guard: "read_operations",
    covers: { file: browser("runs"), needle: "/panel/ejecuciones/" },
  },
  {
    id: "page:src/app/panel/consumo/page.tsx#default",
    guard: "read_operations",
    covers: { file: browser("operations"), needle: "/panel/consumo" },
  },
  {
    id: "page:src/app/panel/catalogo/page.tsx#default",
    guard: "read_operations",
    covers: { file: browser("operations"), needle: "/panel/catalogo" },
  },
  {
    id: "page:src/app/panel/analitica/page.tsx#default",
    guard: "read_operations",
    covers: { file: browser("analytics"), needle: "/panel/analitica" },
  },
  {
    id: "page:src/app/panel/cuenta/page.tsx#default",
    guard: "read_operations",
    covers: { file: browser("navigation"), needle: "/panel/cuenta" },
  },
  {
    id: "page:src/app/panel/accesos/page.tsx#default",
    guard: "manage_access",
    covers: { file: browser("invitation"), needle: "/panel/accesos" },
  },
  {
    id: "page:src/app/panel/accesos/auditoria/page.tsx#default",
    guard: "manage_access",
    covers: { file: browser("auditoria"), needle: "/panel/accesos/auditoria" },
  },
];

/** Expected outcome of the guard (`requireActor`) for a caller; derived from `can()`. */
export function expectedOutcome(guard: Guard, caller: Caller): Outcome {
  if (guard === "public") return "allowed";
  if (guard === "better-auth") return "delegated:better-auth";
  if (guard === "bearer-token") return "token-required";
  if (caller === "anonymous") return "redirect:/ingresar";
  return can(caller, guard) ? "allowed" : "redirect:/panel";
}
