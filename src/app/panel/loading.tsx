import { RouteLoading } from "#shared/ui/route-states.tsx";

/** Shown while any /panel page streams in; routes with their own Suspense keep their skeleton. */
export default function PanelLoading() {
  return <RouteLoading />;
}
