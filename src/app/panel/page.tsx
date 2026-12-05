import { Suspense } from "react";
import { Dashboard } from "#features/operations/presentation/dashboard.tsx";
import { ResumenSkeleton } from "#features/operations/presentation/overview/resumen-skeleton.tsx";
import { requireActor } from "#server/auth.ts";
import { readOperations, readTelemetry } from "#server/container.ts";

/** Read per request on the server; the browser never sees the ops credential or the API URL. */
async function Resumen() {
  const [reading, telemetry] = await Promise.all([readOperations(), readTelemetry()]);
  return <Dashboard reading={reading} telemetry={telemetry} />;
}

export default async function OperationsPage() {
  await requireActor("read_operations");
  return (
    <Suspense fallback={<ResumenSkeleton />}>
      <Resumen />
    </Suspense>
  );
}
