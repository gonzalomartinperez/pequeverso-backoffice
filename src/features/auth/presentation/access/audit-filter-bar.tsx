import { es } from "#shared/i18n/es.ts";
import { KitButton } from "#shared/kit/button.tsx";
import { Field, Input, Select } from "#shared/kit/field.tsx";
import { AUDIT_ACTIONS, type AuditFilter, isFiltered } from "../../domain/audit.ts";

const OPTION = {
  invitation_created: es.audit.actions.invitationCreated,
  invitation_revoked: es.audit.actions.invitationRevoked,
  invitation_accepted: es.audit.actions.invitationAccepted,
  member_removed: es.audit.actions.memberRemoved,
} as const;

/**
 * Filters live in the URL (a plain GET form, no script): action, who and a UTC day range. Sticky
 * under the topbar once the container is wide enough that the bar stays short (a tall sticky bar
 * would hide focused rows on phones and at large text sizes).
 */
export function AuditFilterBar({ filter, action }: { filter: AuditFilter; action: string }) {
  return (
    <form
      method="get"
      action={action}
      aria-label={es.audit.filters.label}
      className="@row:sticky @row:top-[calc(var(--shell-strip)+var(--shell-topbar))] @row:z-1 grid grid-cols-1 gap-3 rounded-card border border-sys-line bg-sys-surface-raised p-3 @row:grid-cols-[repeat(4,1fr)_auto] @row:items-end"
    >
      <Field label={es.audit.filters.action}>
        {(control) => (
          <Select {...control} name="accion" defaultValue={filter.action ?? ""}>
            <option value="">{es.audit.filters.anyAction}</option>
            {AUDIT_ACTIONS.map((id) => (
              <option key={id} value={id}>
                {OPTION[id]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={es.audit.filters.who}>
        {(control) => (
          <Input {...control} name="quien" defaultValue={filter.who ?? ""} maxLength={254} />
        )}
      </Field>
      <Field label={es.audit.filters.from}>
        {(control) => (
          <Input {...control} name="desde" type="date" defaultValue={filter.from ?? ""} />
        )}
      </Field>
      <Field label={es.audit.filters.to}>
        {(control) => (
          <Input {...control} name="hasta" type="date" defaultValue={filter.to ?? ""} />
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <KitButton type="submit">{es.audit.filters.apply}</KitButton>
        {isFiltered(filter) ? (
          <a className="text-compact text-sys-fg-link underline underline-offset-4" href={action}>
            {es.audit.filters.clear}
          </a>
        ) : null}
      </div>
    </form>
  );
}
