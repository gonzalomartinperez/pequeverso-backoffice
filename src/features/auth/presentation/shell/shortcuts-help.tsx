"use client";
import { Fragment } from "react";
import { es } from "#shared/i18n/es.ts";
import { Dialog } from "#shared/kit/dialog.tsx";
import { Kbd } from "#shared/kit/kbd.tsx";
import { shortcutsFor } from "./shortcut-model.ts";

/** The single help entry (WCAG 3.2.6): `?` or the "Atajos de teclado" command opens this list. */
export function ShortcutsHelp({
  open,
  onClose,
  owner,
}: {
  open: boolean;
  onClose: () => void;
  owner: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={es.shell.shortcuts.title}
      closeLabel={es.shell.shortcuts.close}
    >
      <p className="mb-3 text-label text-sys-fg-secondary">{es.shell.shortcuts.intro}</p>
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
