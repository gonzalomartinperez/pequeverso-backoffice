import { Suspense } from "react";
import { RunsView } from "#features/operations/presentation/runs/page-view.tsx";
import type { RawParams } from "#features/operations/presentation/runs/query.ts";
import { requireActor } from "#server/auth.ts";
import { readOperations } from "#server/container.ts";
import { RouteLoading } from "#shared/ui/route-states.tsx";

async function Runs({ searchParams }: { searchParams: Promise<RawParams> }) {
  const [reading, params] = await Promise.all([readOperations(), searchParams]);
  return <RunsView reading={reading} params={params} />;
}

export default async function RunsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireActor("read_operations");
  return (
    <Suspense fallback={<RouteLoading />}>
      <Runs searchParams={searchParams} />
    </Suspense>
  );
}
