import { RUN_OUTCOMES, type RunOutcome } from "../../domain/summary.ts";

/** Sortable columns of the list; the URL carries `orden=total` or `orden=-total` (descending). */
export const SORT_KEYS = ["hora", "primer", "total"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type Sort = { key: SortKey; desc: boolean };
export const DEFAULT_SORT: Sort = { key: "hora", desc: true };

export const LANGUAGES = ["es", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

export type RunsQuery = {
  resultado: RunOutcome | null;
  codigo: string | null;
  idioma: Language | null;
  lentas: boolean;
  sort: Sort;
};

export type RawParams = Record<string, string | string[] | undefined>;
export const BASE_PATH = "/panel/ejecuciones";

export const NO_FILTERS: RunsQuery = {
  resultado: null,
  codigo: null,
  idioma: null,
  lentas: false,
  sort: DEFAULT_SORT,
};

function first(value: string | string[] | undefined): string | null {
  const one = Array.isArray(value) ? value[0] : value;
  return typeof one === "string" ? one : null;
}

function oneOf<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return allowed.find((item) => item === value) ?? null;
}

export function parseSort(value: string | null): Sort {
  if (value === null) return DEFAULT_SORT;
  const desc = value.startsWith("-");
  const key = oneOf(desc ? value.slice(1) : value, SORT_KEYS);
  return key ? { key, desc } : DEFAULT_SORT;
}

/**
 * Query parameters are untrusted: an unknown value is ignored (never an error). A code only counts
 * when it appears in the reading, and "lentas" only when the 24 h p95 exists to compare with.
 */
export function parseQuery(
  raw: RawParams,
  known: { codes: readonly string[]; slowAvailable: boolean },
): RunsQuery {
  return {
    resultado: oneOf(first(raw.resultado), RUN_OUTCOMES),
    codigo: oneOf(first(raw.codigo), known.codes),
    idioma: oneOf(first(raw.idioma), LANGUAGES),
    lentas: known.slowAvailable && first(raw.lentas) === "1",
    sort: parseSort(first(raw.orden)),
  };
}

export function hasFilters(query: RunsQuery): boolean {
  return Boolean(query.resultado || query.codigo || query.idioma || query.lentas);
}

/** Link to the list with `patch` applied; defaults are left out so the plain list has a clean URL. */
export function hrefFor(query: RunsQuery, patch: Partial<RunsQuery> = {}): string {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.resultado) params.set("resultado", next.resultado);
  if (next.codigo) params.set("codigo", next.codigo);
  if (next.idioma) params.set("idioma", next.idioma);
  if (next.lentas) params.set("lentas", "1");
  const { key, desc } = next.sort;
  if (key !== DEFAULT_SORT.key || desc !== DEFAULT_SORT.desc) {
    params.set("orden", `${desc ? "-" : ""}${key}`);
  }
  const text = params.toString();
  return text ? `${BASE_PATH}?${text}` : BASE_PATH;
}

/** Clicking the active column flips it; a new column starts with its most useful direction (time and total newest or longest first, first text fastest first). */
export function nextSort(current: Sort, key: SortKey): Sort {
  if (current.key === key) return { key, desc: !current.desc };
  return { key, desc: key !== "primer" };
}
