import { StatusStrip } from "#features/auth/presentation/shell/status-strip.tsx";
import { readOperations } from "#server/container.ts";
import { es } from "#shared/i18n/es.ts";
import type { Preferences } from "#shared/lib/preferences.ts";

/**
 * Status strip with the current reading. `readOperations` is memoized per request, so a page that
 * reads the summary shares this very fetch (no second API call). Streams behind `Suspense`.
 */
export async function LiveStrip({
  environment,
  timeZone,
}: {
  environment: keyof typeof es.shell.environment;
  timeZone: Preferences["timeZone"];
}) {
  const reading = await readOperations();
  const label = es.shell.environment[environment];
  if (reading.status !== "ok")
    return <StatusStrip environment={label} data={{ kind: "unavailable" }} />;
  const readAt = new Intl.DateTimeFormat("es", {
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
    timeZone,
  }).format(reading.fetchedAt);
  return (
    <StatusStrip
      environment={label}
      data={{ kind: reading.summary.service.synthetic ? "synthetic" : "live", readAt }}
    />
  );
}
