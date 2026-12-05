import { StatusStrip } from "#features/auth/presentation/shell/status-strip.tsx";
import { readOperations } from "#server/container.ts";
import { es } from "#shared/i18n/es.ts";

/**
 * Status strip with the current reading. `readOperations` is memoized per request, so a page that
 * reads the summary shares this very fetch (no second API call). Streams behind `Suspense`.
 */
export async function LiveStrip({
  environment,
}: {
  environment: keyof typeof es.shell.environment;
}) {
  const reading = await readOperations();
  const label = es.shell.environment[environment];
  if (reading.status !== "ok")
    return <StatusStrip environment={label} data={{ kind: "unavailable" }} />;
  return (
    <StatusStrip
      environment={label}
      data={{ kind: reading.summary.service.synthetic ? "synthetic" : "live" }}
    />
  );
}
