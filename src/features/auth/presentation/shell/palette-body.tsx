"use client";
import { type RefObject, useEffect, useId, useRef, useState } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { Input } from "#shared/kit/field.tsx";
import { Kbd } from "#shared/kit/kbd.tsx";
import { cn } from "#shared/lib/cn.ts";
import { type Command, comboStep, filterCommands, groupCommands } from "./command-model.ts";
import { type CommandAction, isComposing } from "./shortcut-model.ts";

/**
 * The palette's combobox and option list, split out of command-palette.tsx so the shell loads it
 * on first use (preloaded when idle or when the trigger is approached). It takes focus itself:
 * the dialog opens before this chunk may have arrived.
 */
export function PaletteBody({
  commands,
  onRun,
  input,
}: {
  commands: Command[];
  onRun: (action: CommandAction) => void;
  input: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  useEffect(() => {
    input.current?.focus();
  }, [input]);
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
