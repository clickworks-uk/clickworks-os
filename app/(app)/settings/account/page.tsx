import { requireTenant } from "@/lib/auth/guards";
import { PageHeader } from "@/components/PageHeader";
import { Panel } from "@/components/ui";
import { PasswordForm, TwoFactorForm } from "./AccountForms";

/** The signed-in person's own account. */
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

      <Panel className="mt-5" title="Password">
        <PasswordForm />
      </Panel>

      <Panel className="mt-5" title="Authenticator app">
        <TwoFactorForm />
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
