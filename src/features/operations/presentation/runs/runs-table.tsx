"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { Dialog } from "#shared/kit/dialog.tsx";
import { StatusPill } from "#shared/kit/status-pill.tsx";
import { CopyButton } from "./copy-button.tsx";
import { CONTROLS, keyAction, TYPING } from "./keys.ts";
import type { SortKey } from "./query.ts";
import type { RunRow } from "./rows.ts";
import { RunFacts } from "./run-facts.tsx";

export type SortHeader = { href: string; dir: "asc" | "desc" | null };

const head =
  "bg-sys-surface-inset px-3 py-2 text-left text-label font-semibold text-sys-fg-secondary";
const cell = "border-t border-sys-line px-3 py-2 align-top text-compact tabular-nums";
const t = es.runsView;

function SortableHead({ label, sort }: { label: string; sort: SortHeader }) {
  const Glyph = sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      className={head}
      aria-sort={sort.dir ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
    >
      <Link
        href={sort.href as Route}
        prefetch={false}
        aria-label={t.sortBy(label)}
        className="inline-flex min-h-6 items-center gap-1 whitespace-nowrap hover:underline focus-visible:outline-3 focus-visible:outline-sys-ring"
      >
        {label}
        {sort.dir ? <Glyph aria-hidden="true" className="size-3.5" /> : null}
      </Link>
    </th>
  );
}

/**
 * The list with its peek sheet. `J` and `K` move between rows, `Enter` on a row opens the sheet,
 * `Esc` closes it and focus returns to the row; the keys are handled only inside this element.
 */
export function RunsTable({ rows, sorts }: { rows: RunRow[]; sorts: Record<SortKey, SortHeader> }) {
  const router = useRouter();
  const [active, setActive] = useState(0);
  const [peekAt, setPeek] = useState<number | null>(null);
  // Rows can shrink between readings: a stale index closes the sheet instead of showing nothing.
  const peek = peekAt !== null && peekAt < rows.length ? peekAt : null;
  const opened = useRef<number | null>(null);
  const refs = useRef<(HTMLTableRowElement | null)[]>([]);
  const current = Math.min(active, rows.length - 1);
  const shown = rows[peek ?? current];

  const wide = () => window.matchMedia("(min-width: 768px)").matches;
  const go = (index: number) => router.push(rows[index]?.href as Route);
  const open = (index: number) => {
    if (!wide()) return go(index);
    opened.current = index;
    setPeek(index);
  };
  const move = (delta: number) => {
    const next = Math.min(rows.length - 1, Math.max(0, current + delta));
    setActive(next);
    if (peek === null) refs.current[next]?.focus();
    else setPeek(next);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    const action = keyAction({
      key: event.key,
      altKey: event.altKey,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      typing: target.closest(TYPING) !== null,
      onRow: target === refs.current[current],
    });
    if (!action) return;
    // J and K are left uncancelled: the shell's "g then k" chord must still see its second key.
    if (action !== "next" && action !== "prev") event.preventDefault();
    const run = {
      next: () => move(1),
      prev: () => move(-1),
      route: () => go(current),
      peek: () => open(current),
    };
    run[action]();
  };

  // A native listener (not a JSX handler): the wrapper is not a control, and the sheet is a DOM
  // child of it, so J and K also work while the peek is open.
  const latest = useRef(onKeyDown);
  latest.current = onKeyDown;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = box.current;
    if (node) node.dataset.ready = "true";
    const listener = (event: KeyboardEvent) => latest.current(event);
    node?.addEventListener("keydown", listener);
    return () => node?.removeEventListener("keydown", listener);
  }, []);

  const close = () => {
    const moved = peek !== null && peek !== opened.current;
    setPeek(null);
    // The browser returns focus to the opener (the row or the "Vista rápida" button); only after
    // J or K moved the sheet to another row does that row take focus.
    if (moved) requestAnimationFrame(() => refs.current[peek]?.focus());
  };

  return (
    <div ref={box} data-testid="runs-box">
      <table className="w-full border-collapse" data-testid="runs-table">
        <caption className="sr-only">{t.tableCaption}</caption>
        <thead>
          <tr>
            <SortableHead label={t.columns.time} sort={sorts.hora} />
            <th scope="col" className={head}>
              {es.operations.runs.result}
            </th>
            <th scope="col" className={head}>
              {es.operations.runs.code}
            </th>
            <th scope="col" className={head}>
              {t.columns.withModel}
            </th>
            <th scope="col" className={head}>
              {es.operations.runs.language}
            </th>
            <SortableHead label={es.operations.runs.firstText} sort={sorts.primer} />
            <SortableHead label={es.operations.runs.total} sort={sorts.total} />
            <th scope="col" className={head}>
              {es.operations.runs.id}
            </th>
            <th scope="col" className={`${head} hidden md:table-cell`}>
              <span className="sr-only">{t.columns.actions}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((run, index) => (
            <tr
              key={run.id}
              ref={(node) => {
                refs.current[index] = node;
              }}
              tabIndex={index === current ? 0 : -1}
              data-testid="run-row"
              data-run-id={run.id}
              onFocus={() => setActive(index)}
              onClick={(event) => {
                if (!(event.target as HTMLElement).closest(CONTROLS) && !wide()) go(index);
              }}
              className="focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-sys-ring"
            >
              <th scope="row" className={`${cell} text-left font-normal`}>
                <time dateTime={run.iso} title={run.utc} className="whitespace-nowrap">
                  {run.time}
                </time>
              </th>
              <td className={cell}>
                <StatusPill outcome={run.outcome} />
                {run.replaced ? (
                  <span className="ml-1 text-sys-fg-muted">
                    {es.operations.runs.replacedSuffix}
                  </span>
                ) : null}
              </td>
              <td className={cell}>
                {run.code ? (
                  <>
                    <code>{run.code}</code>
                    <br />
                    <span className="text-sys-fg-muted">{run.codeMeaning}</span>
                  </>
                ) : (
                  es.common.dash
                )}
              </td>
              <td className={cell}>{run.modelCall ? es.common.yes : es.common.no}</td>
              <td className={cell}>{run.language}</td>
              <td className={`${cell} whitespace-nowrap text-right`}>{run.firstText}</td>
              <td className={`${cell} whitespace-nowrap text-right`}>{run.total}</td>
              <td className={cell}>
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Link
                    href={run.href as Route}
                    prefetch={false}
                    className="py-1 font-mono text-sys-fg-link underline underline-offset-4"
                  >
                    {run.id}
                  </Link>
                  <CopyButton value={run.id} />
                </span>
              </td>
              <td className={`${cell} hidden md:table-cell`}>
                <button
                  type="button"
                  onClick={() => open(index)}
                  className="min-h-8 whitespace-nowrap rounded-control px-2 text-sys-fg-link underline underline-offset-4 hover:bg-sys-surface-hover"
                >
                  {t.peek.open}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Dialog
        open={peek !== null}
        onClose={close}
        title={t.peek.title(shown?.id ?? "")}
        closeLabel={t.peek.close}
        side="right"
        className="sm:max-w-120"
      >
        {peek !== null && shown ? (
          <div className="flex flex-col gap-4" data-testid="run-peek">
            <RunFacts run={shown} />
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={shown.href as Route}
                className="min-h-8 py-1 text-sys-fg-link underline underline-offset-4"
              >
                {t.peek.openRoute}
              </Link>
              <CopyButton value={shown.id} />
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
