import { RunDetailView } from "#features/operations/presentation/runs/detail-view.tsx";
import { requireActor } from "#server/auth.ts";
import { readOperations } from "#server/container.ts";

export default async function RunDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireActor("read_operations");
  const [reading, { id }] = await Promise.all([readOperations(), params]);
  return <RunDetailView reading={reading} id={id} />;
}
