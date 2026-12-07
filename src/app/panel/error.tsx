"use client";

import { useEffect } from "react";
import { ROUTE_STATE_TITLE_ID, RouteError } from "#shared/ui/route-states.tsx";

/** Error boundary for /panel and its children; the shell (layout) stays on screen. */
export default function PanelError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // The failed page took focus with it: put it on the new heading.
  useEffect(() => {
    document.getElementById(ROUTE_STATE_TITLE_ID)?.focus();
  }, []);
  return <RouteError {...(error.digest ? { digest: error.digest } : {})} onRetry={reset} />;
}
