"use client";
import { type ReactNode, useRef, useState } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { KitButton } from "#shared/kit/button.tsx";
import { Dialog } from "#shared/kit/dialog.tsx";
import { Field, Input } from "#shared/kit/field.tsx";
import { useReady } from "../use-ready.tsx";
import { confirmMatches } from "./access-model.ts";

/**
 * Destructive action behind a modal dialog (design playbook section 7, 10.6). The consequence is
 * stated first; with `typeToConfirm` the action stays disabled until that text (an e-mail) is typed.
 * Escape and the backdrop cancel and focus returns to the trigger; after a success the trigger's
 * row is about to change or disappear, so focus goes to the section heading instead. The server
 * action re-checks the caller's role: this control is only the confirmation step.
 */
export function ConfirmDialog({
  label,
  subject = "",
  title,
  consequence,
  confirmLabel,
  typeToConfirm,
  fallbackFocusId,
  action,
}: {
  label: string;
  /** Names what is affected; empty when the label already says it. */
  subject?: string;
  title: string;
  consequence: ReactNode;
  confirmLabel: string;
  /** Text the person must type to unlock the action. */
  typeToConfirm?: string;
  fallbackFocusId: string;
  action: () => Promise<{ ok: boolean }>;
}) {
  const ready = useReady();
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const unlocked = typeToConfirm === undefined || confirmMatches(typed, typeToConfirm);

  function close() {
    setOpen(false);
    setTyped("");
    // The browser restores focus to the opener; this keeps it deterministic across engines.
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function confirm() {
    if (pending || !unlocked) return;
    setPending(true);
    setFailed(false);
    try {
      const result = await action();
      if (!result.ok) throw new Error("refused");
      setOpen(false);
      setTyped("");
      focusWhenSettled(fallbackFocusId);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <KitButton
        ref={trigger}
        variant="secondary"
        size="sm"
        data-ready={ready}
        disabled={!ready}
        onClick={() => {
          setFailed(false);
          setOpen(true);
        }}
      >
        {label}
        {subject ? <span className="sr-only"> {subject}</span> : null}
      </KitButton>
      <Dialog
        open={open}
        onClose={close}
        title={title}
        closeLabel={es.common.close}
        {...(typeToConfirm === undefined ? {} : { initialFocus: input })}
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void confirm();
          }}
        >
          {subject ? (
            <p className="font-semibold text-sys-fg [overflow-wrap:anywhere]">{subject}</p>
          ) : null}
          <p className="text-compact text-sys-fg-secondary">{consequence}</p>
          {typeToConfirm === undefined ? null : (
            <Field label={es.access.typeToConfirm(typeToConfirm)}>
              {(control) => (
                <Input
                  {...control}
                  ref={input}
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  data-testid="confirm-input"
                />
              )}
            </Field>
          )}
          {failed ? (
            <p role="alert" className="text-compact text-sys-critical-fg">
              {es.common.actionFailed}
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <KitButton variant="ghost" onClick={close}>
              {es.common.cancel}
            </KitButton>
            <KitButton type="submit" variant="destructive" disabled={!unlocked} loading={pending}>
              {confirmLabel}
            </KitButton>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/**
 * Focuses the heading once nothing else claims focus: the dialog's own close (which hands focus
 * back to its vanished opener) and the re-render after the action run on later frames, so a single
 * early focus call can be overwritten. Retries for about a third of a second, then gives up.
 */
function focusWhenSettled(id: string, frames = 20) {
  requestAnimationFrame(() => {
    const target = document.getElementById(id);
    const dialogOpen = document.querySelector("dialog[open]") !== null;
    if (target && !dialogOpen) target.focus();
    if (frames > 0 && (dialogOpen || document.activeElement !== target))
      focusWhenSettled(id, frames - 1);
  });
}
