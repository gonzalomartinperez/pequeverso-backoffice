import { RunsView } from "#features/operations/presentation/runs/page-view.tsx";
import type { RawParams } from "#features/operations/presentation/runs/query.ts";
import { requireActor } from "#server/auth.ts";
import { readOperations } from "#server/container.ts";

export default async function RunsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  await requireActor("read_operations");
  const [reading, params] = await Promise.all([readOperations(), searchParams]);
  return <RunsView reading={reading} params={params} />;
}
