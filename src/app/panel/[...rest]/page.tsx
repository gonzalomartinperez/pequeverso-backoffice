import { notFound } from "next/navigation";
import { requireActor } from "#server/auth.ts";

/** Any unknown /panel/* address renders the panel not-found state inside the shell. */
export default async function PanelUnknownPage() {
  await requireActor("read_operations");
  notFound();
}
