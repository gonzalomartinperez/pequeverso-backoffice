import { es } from "#shared/i18n/es.ts";
import { Skeleton } from "#shared/kit/skeleton.tsx";

/** Same skeleton as the final layout: header, sentence, four tiles, chart panel and side column. */
export function ResumenSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-5" data-testid="resumen-loading">
      <p role="status" className="sr-only">
        {es.resumen.loading}
      </p>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-page-title">{es.resumen.title}</h1>
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <Skeleton className="size-24 rounded-full" />
      </div>
      <Skeleton className="h-12 w-full max-w-3xl" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((tile) => (
          <Skeleton key={tile} className="h-28" />
        ))}
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-12">
        <Skeleton className="h-96 xl:col-span-8" />
        <Skeleton className="h-96 xl:col-span-4" />
      </div>
    </div>
  );
}
