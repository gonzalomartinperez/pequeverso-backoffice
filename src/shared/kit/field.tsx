import { cva } from "class-variance-authority";
import { type ComponentProps, type ReactNode, useId } from "react";
import { cn } from "#shared/lib/cn.ts";

export type FieldControl = {
  id: string;
  "aria-describedby"?: string | undefined;
  "aria-invalid"?: true | undefined;
};

/**
 * Label, hint and error wired to one control. The control comes from the render prop so the ids
 * and `aria-invalid` always match; the error uses `role="alert"` so it is announced when it appears.
 */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (control: FieldControl) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div data-slot="field" className="flex flex-col gap-1">
      <label htmlFor={id} className="text-label font-semibold text-sys-fg">
        {label}
      </label>
      {hint ? (
        <p id={hintId} className="text-caption text-sys-fg-muted">
          {hint}
        </p>
      ) : null}
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {error ? (
        <p id={errorId} role="alert" className="text-label text-sys-critical">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const control = cva(
  "min-h-[var(--sys-density-control)] w-full rounded-control border border-sys-line-control bg-sys-surface px-3 text-base text-sys-fg placeholder:text-sys-fg-muted disabled:opacity-50 aria-invalid:border-sys-critical-line pointer-coarse:min-h-11",
);

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input data-slot="input" className={cn(control(), className)} {...props} />;
}

/** Native select: platform keyboard and screen-reader behaviour, styled only at the edge. */
export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select data-slot="select" className={cn(control(), "pr-8", className)} {...props}>
      {children}
    </select>
  );
}

const tick = cva(
  "size-4 shrink-0 rounded-control border border-sys-line-control bg-sys-surface accent-[var(--sys-accent)] disabled:opacity-50 pointer-coarse:size-6",
);

export function Checkbox({ className, ...props }: Omit<ComponentProps<"input">, "type">) {
  return (
    <input data-slot="checkbox" type="checkbox" className={cn(tick(), className)} {...props} />
  );
}

/** Inline label for a checkbox or switch; the control comes from the render prop. */
export function Choice({
  label,
  children,
}: {
  label: string;
  children: (control: Pick<FieldControl, "id">) => ReactNode;
}) {
  const id = useId();
  return (
    <div data-slot="choice" className="flex items-center gap-2 pointer-coarse:min-h-11">
      {children({ id })}
      <label htmlFor={id} className="text-compact text-sys-fg">
        {label}
      </label>
    </div>
  );
}
