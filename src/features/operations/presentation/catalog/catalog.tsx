import { CircleAlert, TriangleAlert } from "lucide-react";
import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import { Badge } from "#shared/ui/badge.tsx";
import { CopyButton } from "#shared/ui/copy-button.tsx";
import { LedgerList } from "#shared/ui/ledger.tsx";
import type { OpsSummary } from "../../domain/summary.ts";
import { expiryLine, fichaRows, notices, timeline } from "./catalog-model.ts";
import { TimelineRuler } from "./timeline-ruler.tsx";

function Expiry({ summary, now }: { summary: OpsSummary; now: Date }) {
  const line = expiryLine(summary, now);
  return (
    <p className="text-page-title" data-testid="expiry">
      {line.state === "ok" ? (
        <>
          {line.before} <span data-marker>{line.duration}</span>
        </>
      ) : "duration" in line ? (
        `${line.before} ${line.duration}`
      ) : (
        line.text
      )}
    </p>
  );
}

/** Catalogo (design playbook 10.5): state only, never catalogue content. */
export function Catalog({ summary, now }: { summary: OpsSummary; now: Date }) {
  const found = notices(summary, now);
  return (
    <>
      <KitCard
        surface="flat"
        className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2"
        data-testid="key-line"
      >
        <Expiry summary={summary} now={now} />
        {summary.service.synthetic ? <Badge tone="quiet">{es.catalogo.fixtureBadge}</Badge> : null}
      </KitCard>
      {found.map((notice) => {
        const Glyph = notice.tone === "danger" ? CircleAlert : TriangleAlert;
        return (
          <div
            key={notice.id}
            data-testid={`notice-${notice.id}`}
            className="flex items-start gap-3 rounded-card border border-sys-line bg-sys-surface-raised p-4 text-compact"
          >
            <Glyph aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <div>
              <h2 className="font-semibold">{notice.title}</h2>
              <p className="mt-1 text-sys-fg-secondary">{notice.body}</p>
            </div>
          </div>
        );
      })}
      <KitCard surface="paper" className="min-w-0" data-testid="ficha">
        <h2 className="text-card-title">{es.catalogo.ficha}</h2>
        <p className="mt-1 text-compact text-sys-fg-muted">{es.catalogo.noContent}</p>
        <LedgerList
          className="mt-3"
          items={fichaRows(summary, now).map((row) => ({
            term: row.term,
            value: (
              <span className="inline-flex flex-wrap items-center gap-x-2">
                <span>{row.text}</span>
                {row.copy ? (
                  <CopyButton
                    value={row.copy}
                    label={es.catalogo.copy(row.term)}
                    copied={es.catalogo.copied}
                    failed={es.catalogo.copyFailed}
                  />
                ) : null}
                {row.hint ? <span className="text-sys-fg-muted">{row.hint}</span> : null}
              </span>
            ),
          }))}
        />
      </KitCard>
      <TimelineRuler timeline={timeline(summary, now)} />
    </>
  );
}
