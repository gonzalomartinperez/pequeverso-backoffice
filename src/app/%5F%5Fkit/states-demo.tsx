"use client";

import { useState } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { RouteError, RouteLoading, RouteNotFound } from "#shared/ui/route-states.tsx";

/** The three /panel route states side by side; retry is wired to a counter so it is testable. */
export function StatesDemo() {
  const [retries, setRetries] = useState(0);
  return (
    <div className="flex w-full flex-col gap-8" data-testid="kit-states">
      <RouteLoading />
      <RouteError digest="kit-0001" onRetry={() => setRetries((count) => count + 1)} />
      <p data-testid="kit-retries" className="text-compact text-sys-fg-muted">
        {es.kit.retries(retries)}
      </p>
      <RouteNotFound />
    </div>
  );
}
