import { Suspense } from "react";
import { UsageView } from "#features/operations/presentation/usage/page-view.tsx";
import { requireActor } from "#server/auth.ts";
import { readOperations } from "#server/container.ts";
import { RouteLoading } from "#shared/ui/route-states.tsx";

async function Usage() {
  const reading = await readOperations();
  return <UsageView reading={reading} />;
}

/** The guard runs before the boundary so a redirect keeps its status; only the read streams. */
export default async function UsagePage() {
  await requireActor("read_operations");
  return (
    <Suspense fallback={<RouteLoading />}>
      <Usage />
    </Suspense>
  );
}
