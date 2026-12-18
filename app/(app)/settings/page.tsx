import Link from "next/link";
import { requireTenant } from "@/lib/auth/guards";
import { getTenant } from "@/lib/queries";
import { PageHeader } from "@/components/PageHeader";
import { Panel, INPUT, BUTTON, Badge } from "@/components/ui";
import { channelIsLive } from "@/lib/automations/engine";
import { saveProfile } from "./actions";

/** What each integration is for, and what it needs to go live. */
const INTEGRATIONS = [
  {
    name: "Email",
    channel: "email" as const,
    what: "Invoice chasing and the weekly report.",
    needs: "RESEND_API_KEY and MAIL_FROM",
  },
  {
    name: "WhatsApp",
    channel: "whatsapp" as const,
    what: "Lead follow-up, booking confirmations, review requests.",
    needs: "A verified Meta business, approved templates, WHATSAPP_TOKEN",
  },
  {
    name: "SMS",
    channel: "sms" as const,
    what: "Missed-call text back and booking reminders.",
    needs: "A Twilio account and TWILIO_AUTH_TOKEN",
  },
];

export default async function SettingsPage() {
  const { tenantId, session } = await requireTenant();
  const tenant = await getTenant(tenantId);
  const isOwner = session.user.role === "owner";

  return (
    <>
      <PageHeader
        title="Settings"
        description="The business, and what it is plugged into."
        action={
          <Link
            href="/settings/templates"
            className="text-[13px] text-accent hover:underline"
          >
            Message templates
          </Link>
        }
      />

      <Panel
        title="Business profile"
        description="These fill the placeholders in every message."
      >
        <form action={saveProfile} className="space-y-4 px-5 py-4">
          <Field label="Business name" name="name" defaultValue={tenant?.name ?? ""} required disabled={!isOwner} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone" name="contactPhone" defaultValue={tenant?.contactPhone ?? ""} disabled={!isOwner} />
            <Field label="Email" name="contactEmail" type="email" defaultValue={tenant?.contactEmail ?? ""} disabled={!isOwner} />
          </div>
          <Field label="Website" name="websiteUrl" defaultValue={tenant?.websiteUrl ?? ""} disabled={!isOwner} />
          <label className="block">
            <span className="text-[13px] font-medium text-ink">Opening hours</span>
            <textarea
              name="openingHours"
              rows={2}
              defaultValue={tenant?.openingHours ?? ""}
              disabled={!isOwner}
              className={`${INPUT} mt-1.5 disabled:opacity-60`}
            />
          </label>

          {isOwner ? (
            <button type="submit" className={BUTTON}>
              Save
            </button>
          ) : (
            <p className="text-[13px] text-ink-muted">
              Only the owner can change the business profile.
            </p>
          )}
        </form>
      </Panel>

      <Panel
        className="mt-5"
        title="Integrations"
        description="What is really connected, and what is being simulated."
      >
        <ul>
          {INTEGRATIONS.map((integration) => {
            const live = channelIsLive(integration.channel);
            return (
              <li
                key={integration.name}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3.5 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium text-ink">{integration.name}</p>
                  <p className="mt-0.5 text-[12px] text-ink-muted">
                    {integration.what}
                    {live ? "" : ` Needs ${integration.needs}.`}
                  </p>
                </div>
                <Badge
                  status={live ? "sent" : "draft"}
                  label={live ? "Connected" : "Mocked"}
                />
              </li>
            );
          })}
          <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium text-ink">AI assistant</p>
              <p className="mt-0.5 text-[12px] text-ink-muted">
                Answers from this business&rsquo;s own data.
                {process.env.ANTHROPIC_API_KEY ? "" : " Needs ANTHROPIC_API_KEY."}
              </p>
            </div>
            <Badge
              status={process.env.ANTHROPIC_API_KEY ? "sent" : "draft"}
              label={process.env.ANTHROPIC_API_KEY ? "Connected" : "Not configured"}
            />
          </li>
        </ul>

        <p className="border-t border-line px-5 py-3 text-[12px] leading-relaxed text-ink-muted">
          A mocked channel still writes the whole message and still asks you to
          approve it. Only the last step — handing it to the network — is
          simulated, and the Outbox says so on every one.
        </p>
      </Panel>
    </>
  );
}

function Field({
  label,
  ...props
}: { label: string } & React.ComponentProps<"input">) {
  return (
    <label className="block">
      <span className="text-[13px] font-medium text-ink">{label}</span>
      <input {...props} className={`${INPUT} mt-1.5 disabled:opacity-60`} />
    </label>
  );
}
