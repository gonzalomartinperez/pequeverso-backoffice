import type { ReactNode } from "react";

/**
 * Settings card (design playbook section 10.6): a `fieldset` named by its heading, with one primary
 * action inside. The heading takes focus when an action removes the control that had it.
 */
export function AccessCard({
  id,
  title,
  hint,
  children,
}: {
  id: string;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-4 rounded-card border border-sys-line bg-sys-surface-raised p-4 sm:p-5">
      <legend className="sr-only">{title}</legend>
      <div className="flex flex-col gap-1">
        <h2
          id={`${id}-title`}
          tabIndex={-1}
          className="font-display text-card-title font-bold focus-visible:outline-none"
        >
          {title}
        </h2>
        {hint ? <p className="text-compact text-sys-fg-secondary">{hint}</p> : null}
      </div>
      {children}
    </fieldset>
  );
}
