import { defaultSelection, profile, type Selection } from "./report.ts";
import { reportSelection } from "./selection.ts";

/** Which daily count the column chart draws; a view choice, never sent to the API. */
export const measures = ["page_views", "section_views", "public_clicks"] as const;
export type Measure = (typeof measures)[number];
export type View = { selection: Selection; measure: Measure };
type Params = Record<string, string | string[] | undefined>;

const PATH = "/panel/analitica";
export const periods = ["day", "week", "month"] as const;
export const offsets = [0, 1, 2] as const;
export const viewports = ["all", "mobile", "tablet", "desktop"] as const;
export const routes = ["all", ...Object.keys(profile)] as readonly Selection["route"][];

export function sectionsOf(route: Selection["route"]): readonly string[] {
  return route === "all" ? [...new Set(Object.values(profile).flat())] : profile[route];
}

function oneOf<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.find((item) => item === value) ?? fallback;
}

/**
 * Reads the address leniently: a repeated, unknown or incompatible value falls back to its default
 * instead of failing the page (unknown parameters are ignored). The result is always a selection
 * the API contract accepts.
 */
export function readView(params: Params): View {
  const pick = (key: string): string | undefined => {
    const value = params[key];
    return typeof value === "string" ? value : value?.[0];
  };
  const route = oneOf(pick("route"), routes, defaultSelection.route);
  const selection = reportSelection({
    period: oneOf(pick("period"), periods, defaultSelection.period),
    offset: oneOf(pick("offset"), ["0", "1", "2"], "0"),
    route,
    section_id: oneOf(pick("section_id"), ["all", ...sectionsOf(route)], "all"),
    viewport_bucket: oneOf(pick("viewport_bucket"), viewports, defaultSelection.viewport_bucket),
    locale: "es",
  });
  return {
    selection: selection ?? defaultSelection,
    measure: oneOf(pick("measure"), measures, "page_views"),
  };
}

/** The view with some fields changed; choosing another page drops a section it does not have. */
export function changed(
  view: View,
  patch: Partial<Selection> & { measure?: Measure | undefined },
): View {
  const { measure = view.measure, ...fields } = patch;
  const selection = { ...view.selection, ...fields };
  const known = sectionsOf(selection.route).includes(selection.section_id);
  return {
    selection: { ...selection, section_id: known ? selection.section_id : "all" },
    measure,
  };
}

/** Address of a view: every field explicit, so a link never depends on defaults. */
export function viewHref(view: View): string {
  const { selection } = view;
  const query = new URLSearchParams({
    period: selection.period,
    offset: String(selection.offset),
    route: selection.route,
    section_id: selection.section_id,
    viewport_bucket: selection.viewport_bucket,
    locale: selection.locale,
    measure: view.measure,
  });
  return `${PATH}?${query}`;
}
