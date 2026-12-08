import { Suspense } from "react";
import { RunDetailView } from "#features/operations/presentation/runs/detail-view.tsx";
import { requireActor } from "#server/auth.ts";
import { readOperations } from "#server/container.ts";
import { RouteLoading } from "#shared/ui/route-states.tsx";

async function RunDetail({ params }: { params: Promise<{ id: string }> }) {
  const [reading, { id }] = await Promise.all([readOperations(), params]);
  return <RunDetailView reading={reading} id={id} />;
}

export default async function RunDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireActor("read_operations");
  return (
    <Suspense fallback={<RouteLoading />}>
      <RunDetail params={params} />
    </Suspense>
  );
}
