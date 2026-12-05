import { AccessCard } from "#features/auth/presentation/access/access-card.tsx";
import { PreferenceControls } from "#features/auth/presentation/account/preference-controls.tsx";
import { SignOutEverywhere } from "#features/auth/presentation/account/sign-out-everywhere.tsx";
import { LinkProviderButton } from "#features/auth/presentation/account-controls.tsx";
import { accessDeps, currentUserName, enabledProviders, requireActor } from "#server/auth.ts";
import { es } from "#shared/i18n/es.ts";
import { revokeOtherSessionsAction } from "../accesos/actions.ts";

export default async function AccountPage() {
  const actor = await requireActor("read_operations");
  const [member, name] = await Promise.all([
    accessDeps().store.memberByEmail(actor.email),
    currentUserName(),
  ]);
  const linked = new Set(member?.providers ?? []);
  // Explicit linking is offered to owners only (Better Auth's /link-social is also refused
  // server-side for anyone else).
  const available =
    actor.role === "owner" ? enabledProviders().filter((provider) => !linked.has(provider.id)) : [];
  const profile = es.account.profile;
  const facts = [
    [profile.name, name ?? profile.none],
    [profile.email, actor.email],
    [profile.role, actor.role === "owner" ? es.common.owner : es.common.viewer],
    [profile.providers, [...linked].join(", ") || es.account.noIdentities],
  ] as const;
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-heading">{es.account.title}</h1>
      <AccessCard id="profile" title={profile.title} hint={profile.hint}>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          {facts.map(([term, value]) => (
            <div key={term} className="min-w-0">
              <dt className="text-label text-sys-fg-secondary">{term}</dt>
              <dd className="text-compact text-sys-fg [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
      </AccessCard>
      <AccessCard
        id="preferences"
        title={es.account.preferences.title}
        hint={es.account.preferences.hint}
      >
        <PreferenceControls />
      </AccessCard>
      <AccessCard id="identities" title={es.account.linkedIdentities} hint={es.account.linkPolicy}>
        <p className="text-compact text-sys-fg">
          {es.account.identitySummary(
            actor.email,
            [...linked].join(", ") || es.account.noIdentities,
          )}
        </p>
        {available.length ? (
          <div className="flex flex-wrap gap-3">
            {available.map((provider) => (
              <LinkProviderButton key={provider.id} provider={provider.id} label={provider.label} />
            ))}
          </div>
        ) : null}
      </AccessCard>
      <AccessCard
        id="everywhere"
        title={es.account.everywhere.title}
        hint={es.account.everywhere.hint}
      >
        <div>
          <SignOutEverywhere endOthers={revokeOtherSessionsAction} />
        </div>
      </AccessCard>
    </div>
  );
}
