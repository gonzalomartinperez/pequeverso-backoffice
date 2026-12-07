"use client";
import { Fragment, useId } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { Dialog } from "#shared/kit/dialog.tsx";
import { Kbd } from "#shared/kit/kbd.tsx";
import { Switch } from "#shared/kit/switch.tsx";
import { shortcutsFor } from "./shortcut-model.ts";

/** The single help entry (WCAG 3.2.6): `?` or the "Atajos de teclado" command opens this list. */
export function ShortcutsHelp({
  open,
  onClose,
  owner,
  singleKeys,
  onSingleKeys,
}: {
  open: boolean;
  onClose: () => void;
  owner: boolean;
  singleKeys: boolean;
  onSingleKeys: (on: boolean) => void;
}) {
  const labelId = useId();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={es.shell.shortcuts.title}
      closeLabel={es.shell.shortcuts.close}
    >
      <p className="mb-3 text-label text-sys-fg-secondary">{es.shell.shortcuts.intro}</p>
      <div className="mb-3 flex items-center justify-between gap-4 text-compact font-semibold">
        <span id={labelId}>{es.shell.shortcuts.singleKeys}</span>
        <Switch aria-labelledby={labelId} checked={singleKeys} onCheckedChange={onSingleKeys} />
      </div>
      <ul aria-label={es.shell.shortcuts.list} className="flex flex-col gap-1">
        {shortcutsFor(owner).map((entry) => (
          <li key={entry.id} className="flex items-center justify-between gap-4 text-compact">
            <span>{entry.label}</span>
            <span className="flex shrink-0 items-center gap-1">
              {entry.keys.map((key, index) => (
                <Fragment key={key}>
                  {index > 0 && entry.keys[0] === "g" ? (
                    <span className="text-caption text-sys-fg-muted">
                      {es.shell.shortcuts.next}
                    </span>
                  ) : null}
                  <Kbd>{key}</Kbd>
                </Fragment>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
