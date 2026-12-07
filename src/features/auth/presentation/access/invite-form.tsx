"use client";
import { Check, Copy, UserPlus } from "lucide-react";
import { useActionState, useState } from "react";
import { es } from "#shared/i18n/messages/client.ts";
import { KitButton } from "#shared/kit/button.tsx";
import { Callout } from "#shared/kit/callout.tsx";
import { Field, Input, Select } from "#shared/kit/field.tsx";
import { INVITATION_TTL_HOURS } from "../../domain/access.ts";
import { useReady } from "../use-ready.tsx";
import { type CopyResult, copyResultFor } from "./access-model.ts";

export type InviteState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "created"; email: string; link: string };

const STATUS_TEXT = {
  copied: es.invitation.copied,
  failed: es.invitation.copyFailed,
} as const;

/**
 * Creates an invitation. The one-time link is shown only in this response and is never stored in
 * clear text: if it is lost, revoke it and create another. It is a secret, and the form says so.
 */
export function InviteForm({
  action,
}: {
  action: (state: InviteState, form: FormData) => Promise<InviteState>;
}) {
  const [state, submit, pending] = useActionState(action, { status: "idle" });
  const ready = useReady();
  // The clipboard answer belongs to one link: a new invitation shows no stale "Copiado".
  const [copy, setCopy] = useState<CopyResult | null>(null);
  const created = state.status === "created" ? state : null;
  const result = created ? copyResultFor(copy, created.link) : null;
  return (
    <div className="flex flex-col gap-4" data-ready={ready}>
      <form action={submit} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field
          label={es.invitation.verifiedEmail}
          hint={es.invitation.expiryHint(INVITATION_TTL_HOURS)}
        >
          {(control) => (
            <Input
              {...control}
              name="email"
              type="email"
              required
              autoComplete="off"
              maxLength={254}
            />
          )}
        </Field>
        <Field label={es.access.role}>
          {(control) => (
            <Select {...control} name="role" defaultValue="viewer">
              <option value="viewer">{es.invitation.viewerOption}</option>
              <option value="owner">{es.invitation.ownerOption}</option>
            </Select>
          )}
        </Field>
        <div className="sm:col-span-2">
          <KitButton type="submit" disabled={!ready} loading={pending}>
            <UserPlus aria-hidden="true" />
            {es.invitation.create}
          </KitButton>
        </div>
      </form>
      {/* The page's one polite announcer for this card; it stays mounted so changes are read. */}
      <p role="status" className="text-compact text-sys-fg">
        {created
          ? result
            ? STATUS_TEXT[result]
            : es.invitation.createdStatus(created.email)
          : null}
      </p>
      {state.status === "error" ? (
        <Callout tone="critical" role="alert">
          <p>{state.message}</p>
        </Callout>
      ) : null}
      {created ? (
        <CreatedLink
          link={created.link}
          copied={result === "copied"}
          onCopy={(outcome) => setCopy({ link: created.link, result: outcome })}
        />
      ) : null}
    </div>
  );
}

function CreatedLink({
  link,
  copied,
  onCopy,
}: {
  link: string;
  copied: boolean;
  onCopy: (outcome: "copied" | "failed") => void;
}) {
  return (
    <Callout tone="warn" data-testid="invitation-created">
      <div className="flex min-w-0 flex-col gap-2">
        <code
          className="block rounded-control bg-sys-surface-raised px-2 py-1 text-caption [overflow-wrap:anywhere]"
          data-testid="invitation-link"
        >
          {link}
        </code>
        <p className="text-label">{es.invitation.secretWarning}</p>
        <div>
          <KitButton
            variant="secondary"
            size="sm"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                onCopy("copied");
              } catch {
                onCopy("failed");
              }
            }}
          >
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copied ? es.invitation.copied : es.invitation.copyLink}
          </KitButton>
        </div>
      </div>
    </Callout>
  );
}
