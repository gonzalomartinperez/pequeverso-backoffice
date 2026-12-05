import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { AppShell } from "#features/auth/presentation/shell/app-shell.tsx";
import { SidebarFooter } from "#features/auth/presentation/shell/sidebar-footer.tsx";
import { StatusStrip } from "#features/auth/presentation/shell/status-strip.tsx";
import { requireActor } from "#server/auth.ts";
import { buildVersion, config } from "#server/env.ts";
import { currentPreferences } from "#server/preferences.ts";
import { es } from "#shared/i18n/es.ts";
import { LiveStrip } from "./live-strip.tsx";

export const metadata: Metadata = {
  title: es.common.siteTitle,
  robots: { index: false, follow: false },
};

/** Every page under /panel requires an account with a role; the role is re-read per request. */
export default async function PanelLayout({ children }: { children: ReactNode }) {
  const actor = await requireActor("read_operations");
  const preferences = await currentPreferences();
  const { environment } = config();
  return (
    <AppShell
      owner={actor.role === "owner"}
      email={actor.email}
      preferences={preferences}
      strip={
        <Suspense
          fallback={<StatusStrip environment={es.shell.environment[environment]} data={null} />}
        >
          <LiveStrip environment={environment} timeZone={preferences.timeZone} />
        </Suspense>
      }
      footer={
        <SidebarFooter environment={es.shell.environment[environment]} version={buildVersion()} />
      }
    >
      {children}
    </AppShell>
  );
}
