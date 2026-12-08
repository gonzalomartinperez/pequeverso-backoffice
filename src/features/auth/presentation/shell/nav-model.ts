import type { Route } from "next";
import { es } from "#shared/i18n/messages/client.ts";

/** The six destinations of the shared information architecture (design playbook section 3). */
export const DESTINATIONS = [
  { id: "overview", href: "/panel", label: es.shell.nav.overview, owner: false },
  { id: "runs", href: "/panel/ejecuciones", label: es.shell.nav.runs, owner: false },
  { id: "usage", href: "/panel/consumo", label: es.shell.nav.usage, owner: false },
  { id: "activity", href: "/panel/analitica", label: es.shell.nav.activity, owner: false },
  { id: "catalog", href: "/panel/catalogo", label: es.shell.nav.catalog, owner: false },
  { id: "access", href: "/panel/accesos", label: es.shell.nav.access, owner: true },
] as const satisfies readonly { id: string; href: Route; label: string; owner: boolean }[];

export type Destination = (typeof DESTINATIONS)[number];

/** Destinations the role may open: the owner-only ones never appear for a viewer. */
export function destinationsFor(owner: boolean): readonly Destination[] {
  return DESTINATIONS.filter((destination) => owner || !destination.owner);
}

/** The current page is the destination itself or anything nested under it (never `/panel` alone). */
export function isCurrent(pathname: string, href: string): boolean {
  return pathname === href || (href !== "/panel" && pathname.startsWith(`${href}/`));
}

export type Crumb = { label: string; href: Route | null };

/** Breadcrumbs of a /panel path: always from Resumen; the last crumb is not a link. */
export function breadcrumbs(pathname: string): Crumb[] {
  const home = { label: es.shell.nav.overview, href: "/panel" } as const;
  const path = pathname.replace(/\/+$/, "");
  const trail: Crumb[] = [home];
  if (path === "/panel") return [{ ...home, href: null }];
  if (!path.startsWith("/panel/")) return [home, { label: es.shell.unknownPage, href: null }];
  const known = DESTINATIONS.find((item) => item.href !== "/panel" && isCurrent(path, item.href));
  if (known) trail.push({ label: known.label, href: known.href });
  else if (path === "/panel/cuenta") trail.push({ label: es.shell.account, href: "/panel/cuenta" });
  else return [home, { label: es.shell.unknownPage, href: null }];
  const rest = known ? path.slice(known.href.length + 1) : "";
  if (rest === "auditoria") trail.push({ label: es.shell.audit, href: null });
  else if (rest) trail.push({ label: es.shell.detail, href: null });
  const last = trail[trail.length - 1];
  if (last) trail[trail.length - 1] = { label: last.label, href: null };
  return trail;
}
