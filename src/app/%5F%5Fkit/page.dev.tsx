import type { Metadata } from "next";
import { es } from "#shared/i18n/es.ts";
import { Kbd } from "#shared/kit/kbd.tsx";
import { KitCard } from "#shared/kit/kit-card.tsx";
import { Skeleton } from "#shared/kit/skeleton.tsx";
import { OUTCOMES, StatusPill } from "#shared/kit/status-pill.tsx";

export const metadata: Metadata = { title: es.kit.metadataTitle, robots: { index: false } };

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`kit-${id}`} className="mt-8">
      <h2 id={`kit-${id}`} className="font-display text-card-title font-bold text-sys-fg">
        {title}
      </h2>
      <div className="mt-3 flex flex-wrap items-start gap-3">{children}</div>
    </section>
  );
}

/**
 * Development-only component kit: every shared kit component in every state (the theme follows the system preference).
 * `page.dev.tsx` is a route only outside production builds (`pageExtensions` in next.config.ts),
 * so production never contains it (tests/browser/sign-in.spec.ts checks the 404 and the route
 * manifest). The page reads no environment (tests/unit/leak-scan.test.ts).
 * The folder is `%5F%5Fkit` because a leading underscore would make it a private folder.
 */
export default function KitPage() {
  return (
    <main id="contenido" className="mx-auto max-w-6xl bg-sys-canvas px-4 py-8 sm:px-6">
      <h1 className="font-display text-page-title font-bold text-sys-fg">{es.kit.title}</h1>
      <p data-testid="kit-marker" className="text-sys-fg-secondary">
        {es.kit.description}
      </p>
      <Section id="outcomes" title={es.kit.sections.outcomes}>
        {OUTCOMES.map((outcome) => (
          <StatusPill key={outcome} outcome={outcome} />
        ))}
      </Section>
      <Section id="surfaces" title={es.kit.sections.surfaces}>
        {(["flat", "paper", "inset"] as const).map((surface) => (
          <KitCard key={surface} surface={surface} className="w-56">
            {es.kit.surfaceNames[surface]}
          </KitCard>
        ))}
      </Section>
      <Section id="loading" title={es.kit.sections.loading}>
        <div className="w-56 space-y-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </Section>
      <Section id="keys" title={es.kit.sections.keys}>
        <p className="flex items-center gap-2 text-sys-fg-secondary">
          <Kbd>{es.kit.keyLabels.control}</Kbd>
          <Kbd>{es.kit.keyLabels.k}</Kbd>
          {es.kit.shortcutHint}
        </p>
      </Section>
    </main>
  );
}
