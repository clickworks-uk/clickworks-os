import Link from "next/link";
import { requireTenant } from "@/lib/auth/guards";
import {
  bookingsTomorrow,
  coldLeads,
  dashboardTotals,
  getTenant,
  listOutbox,
  overdueInvoices,
} from "@/lib/queries";
import { PageHeader } from "@/components/PageHeader";
import { ScenarioButton } from "./demo/ScenarioButton";
import { Panel, Empty, Stat, Badge, BUTTON_QUIET } from "@/components/ui";
import { money, dateAndTime, relative, STAGE_LABELS } from "@/lib/format";

/** What needs attention, in the order it needs it. */
export default async function Dashboard() {
  const { tenantId, session } = await requireTenant();

  const [totals, drafts, cold, overdue, soon, tenant] = await Promise.all([
    dashboardTotals(tenantId),
    listOutbox(tenantId),
    coldLeads(tenantId),
    overdueInvoices(tenantId),
    bookingsTomorrow(tenantId),
    getTenant(tenantId),
  ]);

  const waiting = drafts.filter((row) => row.status === "draft");
  const firstName = (session.user.name ?? "").trim().split(/\s+/)[0];

  return (
    <>
      <PageHeader
        title="Today"
        description={
          firstName
            ? `What needs you, ${firstName}.`
            : "What needs you, and what can wait."
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="New leads" value={String(totals.newLeads)} hint="Not yet contacted" />
        <Stat
          label="Waiting on you"
          value={String(totals.waitingApproval)}
          hint="Drafts to approve"
          tone={totals.waitingApproval > 0 ? "warn" : undefined}
        />
        <Stat label="Open pipeline" value={money(totals.openPipeline)} hint="Quoted and booked" />
        <Stat
          label="Unpaid"
          value={money(totals.unpaidPence)}
          hint={overdue.length ? `${overdue.length} overdue` : "Nothing overdue"}
          tone={overdue.length ? "bad" : undefined}
        />
      </div>

      {tenant?.plan === "demo" ? (
        <Panel
          className="mt-6"
          title="Demo scenario"
          description="Plays the whole story through the real code: enquiry, follow-up, booking, reminder, job done, review, invoice paid."
        >
          <ScenarioButton />
        </Panel>
      ) : null}

      {/* Approvals first: nothing else matters if a customer is waiting. */}
      <Panel
        className="mt-5"
        title="Waiting for approval"
        description="Nothing is sent until you release it."
        action={
          <Link href="/outbox" className="text-[13px] text-accent hover:underline">
            Outbox
          </Link>
        }
      >
        {waiting.length === 0 ? (
          <Empty>Nothing waiting. Everything drafted has been dealt with.</Empty>
        ) : (
          <ul>
            {waiting.slice(0, 5).map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-line px-5 py-3.5 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium text-ink">
                    {row.contactName ?? row.toAddress}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-muted">
                    {row.body}
                  </p>
                </div>
                <Badge status={row.channel} />
                <Link href="/outbox" className={BUTTON_QUIET}>
                  Review
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Tomorrow" description="The next day and a half.">
          {soon.length === 0 ? (
            <Empty>Nothing in the diary.</Empty>
          ) : (
            <ul>
              {soon.map((booking) => (
                <li
                  key={booking.id}
                  className="flex items-center gap-4 border-b border-line px-5 py-3 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] text-ink">{booking.subject}</p>
                    <p className="mt-0.5 text-[12px] text-ink-muted">
                      {booking.contactName ? `${booking.contactName} · ` : ""}
                      {dateAndTime(booking.startsAt)}
                    </p>
                  </div>
                  <Badge status={booking.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Gone cold"
          description="Not contacted in a fortnight, and not closed."
        >
          {cold.length === 0 ? (
            <Empty>Nobody has been left hanging.</Empty>
          ) : (
            <ul>
              {cold.slice(0, 5).map((contact) => (
                <li
                  key={contact.id}
                  className="flex items-center gap-4 border-b border-line px-5 py-3 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/contacts/${contact.id}`}
                      className="truncate text-[14px] text-ink hover:underline"
                    >
                      {contact.name}
                    </Link>
                    <p className="mt-0.5 text-[12px] text-ink-muted">
                      {contact.lastContactedAt
                        ? `Last contacted ${relative(contact.lastContactedAt)}`
                        : `Added ${relative(contact.createdAt)}, never contacted`}
                    </p>
                  </div>
                  <Badge status={contact.stage} label={STAGE_LABELS[contact.stage]} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
