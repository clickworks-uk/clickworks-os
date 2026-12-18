import { requireTenant } from "@/lib/auth/guards";
import { PageHeader } from "@/components/PageHeader";
import { Panel } from "@/components/ui";

/**
 * The signed-in person's own account.
 *
 * Password changes and resetting two-factor are not built yet, and saying
 * so beats a button that does nothing.
 */
export default async function AccountPage() {
  const { session } = await requireTenant();

  return (
    <>
      <PageHeader title="Your account" description={session.user.email ?? ""} />

      <Panel title="Signed in as">
        <dl className="space-y-3 px-5 py-4 text-[13px]">
          <Row label="Name" value={session.user.name ?? "—"} />
          <Row label="Email" value={session.user.email ?? "—"} />
          <Row label="Role" value={session.user.role === "owner" ? "Owner" : "Staff"} />
          <Row label="Two-factor" value="On — required at every sign-in" />
        </dl>
      </Panel>

      <Panel className="mt-5" title="Not built yet">
        <p className="px-5 py-4 text-[13px] leading-relaxed text-ink-muted">
          Changing your password and resetting two-factor from here are Phase 2.
          Until then, both are done by whoever administers the database — and
          your recovery codes are what get you back in if you lose your phone.
        </p>
      </Panel>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-right text-ink">{value}</dd>
    </div>
  );
}
