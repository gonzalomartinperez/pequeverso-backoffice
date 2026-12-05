"use client";

import { useState } from "react";
import { es } from "#shared/i18n/es.ts";
import { KitButton } from "#shared/kit/button.tsx";
import { Dialog } from "#shared/kit/dialog.tsx";
import { Menu } from "#shared/kit/menu.tsx";
import { Tabs } from "#shared/kit/tabs.tsx";
import { type ToastItem, ToastRegion } from "#shared/kit/toast.tsx";
import { Tooltip } from "#shared/kit/tooltip.tsx";

const copy = es.kit.overlayLabels;

/** Client-only demo of the interactive overlays; the page itself stays a server component. */
export function OverlaysDemo() {
  const [dialog, setDialog] = useState<"dialog" | "sheet" | null>(null);
  const [saving, setSaving] = useState(false);
  const [saves, setSaves] = useState(0);
  const [added, setAdded] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([
    { id: "1", tone: "ok", message: copy.toasts.ok },
    { id: "2", tone: "critical", message: copy.toasts.critical },
    { id: "3", tone: "info", message: copy.toasts.info },
  ]);
  return (
    <div className="grid w-full gap-6">
      <Tabs
        label={copy.tabsLabel}
        items={[
          { id: "runs", label: copy.tabs.runs, panel: copy.tabBody.runs },
          { id: "usage", label: copy.tabs.usage, panel: copy.tabBody.usage },
        ]}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Menu
          trigger={copy.menuTrigger}
          label={copy.menuLabel}
          items={[
            { id: "copy", label: copy.menuItems.copy, onSelect: () => undefined },
            {
              id: "revoke",
              label: copy.menuItems.revoke,
              onSelect: () => undefined,
              destructive: true,
            },
          ]}
        />
        <Tooltip text={copy.tooltipText}>
          {(described) => (
            <KitButton variant="secondary" {...described}>
              {copy.tooltipTrigger}
            </KitButton>
          )}
        </Tooltip>
        <KitButton onClick={() => setDialog("dialog")}>{copy.openDialog}</KitButton>
        <KitButton variant="secondary" onClick={() => setDialog("sheet")}>
          {copy.openSheet}
        </KitButton>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <KitButton
          loading={saving}
          onClick={() => {
            setSaves((count) => count + 1);
            setSaving(true);
          }}
        >
          {copy.saveDemo}
        </KitButton>
        <KitButton variant="secondary" onClick={() => setSaving(false)}>
          {copy.saveFinish}
        </KitButton>
        <p className="text-sys-fg-secondary">
          {copy.saveCount}: <output data-testid="save-count">{saves}</output>
        </p>
        <KitButton
          variant="secondary"
          onClick={() => {
            setAdded((count) => count + 1);
            setToasts((list) => [
              ...list,
              { id: `added-${added}`, tone: "info", message: copy.addedToast },
            ]);
          }}
        >
          {copy.addToast}
        </KitButton>
      </div>
      <Dialog
        open={dialog === "dialog"}
        onClose={() => setDialog(null)}
        title={copy.dialogTitle}
        closeLabel={copy.close}
      >
        <p>{copy.dialogBody}</p>
      </Dialog>
      <Dialog
        open={dialog === "sheet"}
        onClose={() => setDialog(null)}
        title={copy.dialogTitle}
        closeLabel={copy.close}
        side="right"
      >
        <p>{copy.dialogBody}</p>
      </Dialog>
      <ToastRegion
        items={toasts}
        dismissLabel={copy.dismiss}
        onDismiss={(id) => setToasts((list) => list.filter((item) => item.id !== id))}
      />
    </div>
  );
}
