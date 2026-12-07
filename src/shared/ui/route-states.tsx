"use client";

import Link from "next/link";
import { es } from "#shared/i18n/messages/client.ts";
import { KitButton } from "#shared/kit/button.tsx";
import { buttonStyles } from "#shared/kit/button-styles.ts";
import { Skeleton } from "#shared/kit/skeleton.tsx";

export const ROUTE_STATE_TITLE_ID = "route-state-title";

const t = es.routeStates;

/** Generic page placeholder for a route that is still loading (opacity pulse only). */
export function RouteLoading() {
  return (
    <div aria-busy="true" className="flex flex-col gap-5" data-testid="panel-loading">
      <p role="status" className="sr-only">
        {t.loading}
      </p>
      <Skeleton className="h-9 w-56 max-w-full" />
      <Skeleton className="h-4 w-80 max-w-full" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((tile) => (
          <Skeleton key={tile} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-80 w-full" />
    </div>
  );
}

const backLink = buttonStyles({ variant: "secondary" });

/** Error state: says what happened, that nothing changed, and offers a retry plus a way out. */
export function RouteError({ digest, onRetry }: { digest?: string; onRetry: () => void }) {
  return (
    <section aria-labelledby={ROUTE_STATE_TITLE_ID} className="flex max-w-xl flex-col gap-3">
      <h1
        id={ROUTE_STATE_TITLE_ID}
        tabIndex={-1}
        className="text-page-title focus-visible:outline-none"
      >
        {t.errorTitle}
      </h1>
      <p className="text-sys-fg-secondary">{t.errorBody}</p>
      {digest ? <p className="text-compact text-sys-fg-muted">{t.errorReference(digest)}</p> : null}
      <div className="mt-2 flex flex-wrap gap-3">
        <KitButton variant="primary" onClick={onRetry}>
          {t.retry}
        </KitButton>
        <Link href="/panel" className={backLink}>
          {t.backToSummary}
        </Link>
      </div>
    </section>
  );
}

/** Not-found state inside the shell, so the navigation stays available. */
export function RouteNotFound() {
  return (
    <section aria-labelledby={ROUTE_STATE_TITLE_ID} className="flex max-w-xl flex-col gap-3">
      <h1 id={ROUTE_STATE_TITLE_ID} className="text-page-title">
        {t.notFoundTitle}
      </h1>
      <p className="text-sys-fg-secondary">{t.notFoundBody}</p>
      <div className="mt-2">
        <Link href="/panel" className={backLink}>
          {t.backToSummary}
        </Link>
      </div>
    </section>
  );
}
