import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { es } from "#shared/i18n/es.ts";
import { KitCard } from "#shared/kit/kit-card.tsx";
import type { ReviewItem, ReviewTone } from "./review.ts";

const TONE = {
  critical: { Glyph: CircleAlert, color: "text-sys-critical-fg" },
  warn: { Glyph: TriangleAlert, color: "text-sys-warn-fg" },
  info: { Glyph: Info, color: "text-sys-info-fg" },
} as const satisfies Record<ReviewTone, unknown>;

export function ReviewList({ items }: { items: ReviewItem[] }) {
  return (
    <KitCard surface="paper" className="min-w-0" data-testid="review">
      <h2 className="text-card-title">{es.resumen.review.title}</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-compact text-sys-fg-secondary">{es.resumen.review.empty}</p>
      ) : (
        <ul className="mt-3 flex list-none flex-col gap-3 p-0">
          {items.map((item) => {
            const { Glyph, color } = TONE[item.tone];
            return (
              <li key={item.id} className="flex min-w-0 gap-2 text-compact">
                <Glyph aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${color}`} />
                <div className="min-w-0">
                  <p>
                    <span className="sr-only">{es.resumen.review.tone[item.tone]}: </span>
                    {item.text}
                  </p>
                  {item.link ? (
                    <Link
                      href={item.link.href as Route}
                      prefetch={false}
                      className="inline-block py-1 text-sys-fg-link underline underline-offset-4"
                    >
                      {item.link.label}
                    </Link>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </KitCard>
  );
}
