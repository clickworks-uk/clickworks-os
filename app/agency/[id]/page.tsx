import { notFound } from "next/navigation";
import { requireAgency } from "@/lib/auth/guards";
import { clientDetail } from "@/lib/agency";
import { PageHeader } from "@/components/PageHeader";
import { Panel, Empty, Badge } from "@/components/ui";
import { money, relative, shortDate, STAGE_LABELS, AUTOMATION_LABELS } from "@/lib/format";

/*
  One client, read-only.

  Everything a Clickworks person needs to tell an owner what to do, and
  nothing that would let them do it on the owner's behalf. There is no
  approve button here on purpose — a message going out under a business's
  name should be released by that business.
*/
export default async function AgencyClientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAgency();
  const { id } = await params;

  const detail = await clientDetail(id);
  if (!detail) notFound();

  const { tenant, people, waiting, overdue, stale, team } = detail;
  const total = people.reduce((sum, row) => sum + row.count, 0);

  return (
    <>
      <PageHeader
        title={tenant.name}
        description={[
          tenant.plan === "demo" ? "Demo business" : "Live",
          tenant.contactPhone,
          tenant.openingHours,
        ]
          .filter(Boolean)
          .join(" · ")}
        breadcrumb={[{ label: "Every client", href: "/agency" }]}
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-5">
          <Panel
            title="Waiting for their approval"
            description={
              waiting.length
                ? "Tell them. Do not approve it for them."
                : undefined
            }
          >
            {waiting.length === 0 ? (
              <Empty>Nothing waiting.</Empty>
            ) : (
              <ul>
                {waiting.map((row) => (
                  <li
                    key={row.id}
                    className="border-b border-line px-5 py-3.5 last:border-b-0"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-[14px] font-medium text-ink">
                        {row.contactName ?? "Unattached"}
                      </span>
                      <Badge status={row.channel} />
                      {row.automationKey ? (
                        <span className="text-[12px] text-ink-muted">
                          {AUTOMATION_LABELS[row.automationKey]}
                        </span>
                      ) : null}
                      <span className="text-[12px] text-ink-muted">
                        drafted {relative(row.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-ink-muted">
                      {row.body}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Overdue invoices">
            {overdue.length === 0 ? (
              <Empty>Nothing overdue.</Empty>
            ) : (
              <ul>
                {overdue.map((invoice) => (
                  <li
                    key={invoice.id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3 last:border-b-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] text-ink">
                        {invoice.description}
                      </p>
                      <p className="mt-0.5 text-[12px] text-ink-muted">
                        {invoice.reference} · due {shortDate(invoice.dueOn)} ·
                        chased {invoice.chaseCount}×
                      </p>
                    </div>
                    <span className="text-[14px] font-medium text-bad">
                      {money(invoice.amountPence, invoice.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Gone cold" description="Not contacted in a fortnight.">
            {stale.length === 0 ? (
              <Empty>Nobody has been left hanging.</Empty>
            ) : (
              <ul>
                {stale.map((contact) => (
                  <li
                    key={contact.id}
                    className="flex items-center gap-4 border-b border-line px-5 py-3 last:border-b-0"
                  >
                    <span className="min-w-0 flex-1 truncate text-[14px] text-ink">
                      {contact.name}
                    </span>
                    <span className="text-[12px] text-ink-muted">
                      {contact.lastContactedAt
                        ? relative(contact.lastContactedAt)
                        : "never contacted"}
                    </span>
                    <Badge status={contact.stage} label={STAGE_LABELS[contact.stage]} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Pipeline" description={`${total} in total.`}>
            <dl className="space-y-2 px-5 py-4 text-[13px]">
              {people.length === 0 ? (
                <p className="text-ink-muted">Nobody yet.</p>
              ) : (
                people.map((row) => (
                  <div key={row.stage} className="flex items-baseline justify-between gap-4">
                    <dt className="text-ink-muted">{STAGE_LABELS[row.stage]}</dt>
                    <dd className="tabular-nums text-ink">{row.count}</dd>
                  </div>
                ))
              )}
            </dl>
          </Panel>

          <Panel title="Their people">
            <ul className="divide-y divide-line">
              {team.map((member) => (
                <li key={member.id} className="px-5 py-3">
                  <p className="text-[13px] font-medium text-ink">{member.name}</p>
                  <p className="mt-0.5 text-[12px] text-ink-muted">
                    {member.email} · {member.role}
                  </p>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Lead capture">
            <div className="space-y-2 px-5 py-4 text-[12px] leading-relaxed text-ink-muted">
              <p>
                Form:{" "}
                <code className="font-mono text-ink">/enquiry?for={tenant.slug}</code>
              </p>
              <p>
                Webhook tenant:{" "}
                <code className="font-mono text-ink">{tenant.slug}</code>
              </p>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
