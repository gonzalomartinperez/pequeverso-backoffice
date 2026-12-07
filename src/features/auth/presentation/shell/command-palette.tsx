"use client";
import { Search } from "lucide-react";
import { type RefObject, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { KitButton } from "#shared/kit/button.tsx";
import { Dialog } from "#shared/kit/dialog.tsx";
import { Input } from "#shared/kit/field.tsx";
import { Kbd } from "#shared/kit/kbd.tsx";
import { cn } from "#shared/lib/cn.ts";
import { type Command, comboStep, filterCommands, groupCommands } from "./command-model.ts";
import {
  type CommandAction,
  isComposing,
  PALETTE_KEYSHORTCUTS,
  paletteHint,
} from "./shortcut-model.ts";

const subscribe = () => () => {};
/** Platform hint for the trigger: the server and the first client render say Ctrl, so hydration matches. */
function useIsMac(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  );
}

/**
 * Topbar trigger of the palette: a button with a visible name and the Ctrl/Cmd+K hint (the hint
 * hides on touch screens, where there is no keyboard to press).
 */
export function PaletteTrigger({
  onOpen,
  triggerRef,
}: {
  onOpen: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const mac = useIsMac();
  return (
    <KitButton
      ref={triggerRef}
      variant="secondary"
      className="px-2.5 sm:px-4"
      onClick={onOpen}
      aria-keyshortcuts={PALETTE_KEYSHORTCUTS}
    >
      <Search aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">{es.shell.palette.trigger}</span>
      <Kbd aria-hidden="true" className="hidden lg:inline-flex pointer-coarse:hidden">
        {paletteHint(mac)}
      </Kbd>
    </KitButton>
  );
}

/**
 * The palette: a native modal `<dialog>` (kit Dialog) around an owned combobox. Focus stays in the
 * input and the highlighted option is exposed with `aria-activedescendant`; arrows move it, Enter
 * runs it, Escape closes. The body mounts on open, so every opening starts with an empty query.
 */
export function CommandPalette({
  open,
  onClose,
  commands,
  onRun,
  triggerRef,
}: {
  open: boolean;
  onClose: () => void;
  commands: Command[];
  onRun: (action: CommandAction) => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const input = useRef<HTMLInputElement>(null);
  // Closing hands focus back to whatever opened it; when that was no control (the `/` key from the
  // page body), the trigger gets it.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open && document.activeElement === document.body) {
      triggerRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open, triggerRef]);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={es.shell.palette.title}
      closeLabel={es.shell.palette.close}
      initialFocus={input}
    >
      {open ? <PaletteBody commands={commands} onRun={onRun} input={input} /> : null}
    </Dialog>
  );
}

function PaletteBody({
  commands,
  onRun,
  input,
}: {
  commands: Command[];
  onRun: (action: CommandAction) => void;
  input: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const sections = groupCommands(filterCommands(commands, query));
  const flat = sections.flatMap((section) => section.items);
  const current = Math.min(active, flat.length - 1);
  const optionId = (index: number) => `${id}-option-${index}`;
  // Only a keyboard move scrolls: a hover must not make the list jump under the pointer.
  const byKeyboard = useRef(false);
  useEffect(() => {
    if (!byKeyboard.current) return;
    byKeyboard.current = false;
    document.getElementById(`${id}-option-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [id, current]);
  let offset = 0;
  return (
    <div className="flex flex-col gap-3">
      <Input
        ref={input}
        role="combobox"
        aria-expanded={flat.length > 0}
        aria-controls={flat.length > 0 ? `${id}-list` : undefined}
        aria-activedescendant={flat.length > 0 ? optionId(current) : undefined}
        aria-autocomplete="list"
        aria-label={es.shell.palette.input}
        placeholder={es.shell.palette.placeholder}
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          const step = isComposing({ ...event, ...event.nativeEvent })
            ? null
            : comboStep(event.key, current, flat);
          if (!step) return;
          event.preventDefault();
          if (step.type === "run") onRun(step.command.action);
          else {
            byKeyboard.current = true;
            setActive(step.index);
          }
        }}
      />
      <p
        role="status"
        className={cn(flat.length > 0 ? "sr-only" : "px-3 py-4 text-center text-sys-fg-muted")}
      >
        {flat.length > 0 ? es.shell.palette.results(flat.length) : es.shell.palette.empty}
      </p>
      {flat.length > 0 ? (
        <div
          id={`${id}-list`}
          role="listbox"
          aria-label={es.shell.palette.list}
          className="flex max-h-72 flex-col gap-2 overflow-y-auto"
        >
          {sections.map((section) => {
            const start = offset;
            offset += section.items.length;
            return (
              <fieldset
                key={section.group}
                aria-label={es.shell.palette.groups[section.group]}
                className="m-0 min-w-0 border-0 p-0"
              >
                <p
                  aria-hidden="true"
                  className="px-3 pb-1 text-caption font-semibold text-sys-fg-muted"
                >
                  {es.shell.palette.groups[section.group]}
                </p>
                {section.items.map((command, position) => (
                  <PaletteOption
                    key={command.id}
                    id={optionId(start + position)}
                    command={command}
                    selected={start + position === current}
                    onHover={() => setActive(start + position)}
                    onRun={onRun}
                  />
                ))}
              </fieldset>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function PaletteOption({
  id,
  command,
  selected,
  onHover,
  onRun,
}: {
  id: string;
  command: Command;
  selected: boolean;
  onHover: () => void;
  onRun: (action: CommandAction) => void;
}) {
  return (
    // The combobox input keeps focus and owns the keyboard (aria-activedescendant): options are
    // pointer targets (a click needs press and release on the same option, WCAG 2.5.2) and never in
    // the tab order; the key handler only covers a programmatic focus.
    <div
      id={id}
      role="option"
      tabIndex={-1}
      aria-selected={selected}
      onMouseMove={onHover}
      // Keeping the press from moving focus leaves the caret in the input.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onRun(command.action)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") onRun(command.action);
      }}
      className={cn(
        "flex min-h-[var(--sys-density-control)] cursor-pointer items-center justify-between gap-3 rounded-control px-3 text-compact pointer-coarse:min-h-11",
        selected ? "bg-sys-surface-selected text-sys-fg" : "text-sys-fg-secondary",
      )}
    >
      <span className="min-w-0 truncate">{command.label}</span>
      <span aria-hidden="true" className="flex shrink-0 gap-1">
        {command.keys.map((key) => (
          <Kbd key={key}>{key}</Kbd>
        ))}
      </span>
    </div>
  );
}
