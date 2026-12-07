import { Suspense } from "react";
import { CatalogView } from "#features/operations/presentation/catalog/page-view.tsx";
import { requireActor } from "#server/auth.ts";
import { readOperations } from "#server/container.ts";
import { RouteLoading } from "#shared/ui/route-states.tsx";

async function Catalog() {
  const reading = await readOperations();
  return <CatalogView reading={reading} />;
}

export default async function CatalogPage() {
  await requireActor("read_operations");
  return (
    <Suspense fallback={<RouteLoading />}>
      <Catalog />
    </Suspense>
  );
}
