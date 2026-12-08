import { es } from "#shared/i18n/messages/client.ts";

/** Environment and build version at the foot of the sidebar (both known without an API call). */
export function SidebarFooter({ environment, version }: { environment: string; version: string }) {
  return (
    <div className="flex flex-col items-start gap-1.5 px-1">
      <span className="rounded-pill border border-sys-line-control px-2 py-0.5 text-label font-semibold text-sys-fg-secondary">
        {environment}
      </span>
      <span className="max-w-full truncate font-mono text-caption text-sys-fg-secondary">
        {es.shell.version(version)}
      </span>
    </div>
  );
}
