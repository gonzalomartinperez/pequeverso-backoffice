import { es } from "#shared/i18n/es.ts";
import { type Chip, FilterChips } from "#shared/ui/filter-chips.tsx";
import {
  changed,
  offsets,
  periods,
  routes,
  sectionsOf,
  type View,
  viewHref,
  viewports,
} from "../domain/filters.ts";
import type { Selection } from "../domain/report.ts";

const t = es.analytics.filters;
const PERIOD: Record<Selection["period"], string> = { day: t.day, week: t.week, month: t.month };
const OFFSET: Record<Selection["offset"], string> = {
  0: t.current,
  1: t.previous,
  2: t.twoBefore,
};
const ROUTE: Record<string, string> = {
  all: t.allPages,
  "/": t.home,
  "/grafismo-fonetico/": t.phoneticGraphism,
};
const VIEWPORT: Record<Selection["viewport_bucket"], string> = {
  all: t.allViewports,
  mobile: t.mobile,
  tablet: t.tablet,
  desktop: t.desktop,
};

/** Chips for one field: each links to the view with only that field changed. */
function chips<K extends keyof Selection>(
  view: View,
  key: K,
  options: readonly Selection[K][],
  label: (value: Selection[K]) => string,
): Chip[] {
  return options.map((value) => ({
    id: String(value),
    label: label(value),
    href: viewHref(changed(view, { [key]: value })),
    active: view.selection[key] === value,
  }));
}

/** Period and interval: the range of the report. */
function RangePicker({ view }: { view: View }) {
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-3" data-testid="range-picker">
      <FilterChips
        label={t.period}
        chips={chips(view, "period", periods, (value) => PERIOD[value])}
      />
      <FilterChips
        label={t.interval}
        chips={chips(view, "offset", offsets, (value) => OFFSET[value])}
      />
    </div>
  );
}

export function FilterBar({ view }: { view: View }) {
  const { selection } = view;
  return (
    <div className="flex flex-col gap-4" data-testid="filter-bar">
      <RangePicker view={view} />
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <FilterChips
          label={t.page}
          chips={chips(view, "route", routes, (value) => ROUTE[value] ?? value)}
        />
        <FilterChips
          label={t.section}
          chips={chips(
            view,
            "section_id",
            ["all", ...sectionsOf(selection.route)] as Selection["section_id"][],
            (value) => (value === "all" ? t.allSections : (es.analytics.sections[value] ?? value)),
          )}
        />
        <FilterChips
          label={t.viewport}
          chips={chips(view, "viewport_bucket", viewports, (value) => VIEWPORT[value])}
        />
      </div>
    </div>
  );
}
