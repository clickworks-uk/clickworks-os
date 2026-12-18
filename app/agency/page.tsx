import Link from "next/link";
import { requireAgency } from "@/lib/auth/guards";
import {
  agencyTotals,
  clientSummaries,
  lastSweeps,
  oldestWaiting,
} from "@/lib/agency";
import { PageHeader } from "@/components/PageHeader";
import { Panel, Empty, Stat, Badge } from "@/components/ui";
import { money, relative } from "@/lib/format";

/** Every client at once, worst first. */
export default async function AgencyPage() {
  await requireAgency();

  const [totals, clients, waiting, sweeps] = await Promise.all([
    agencyTotals(),
    clientSummaries(),
    oldestWaiting(8),
    lastSweeps(3),
  ]);

  /*
    Sorted by what is wrong rather than alphabetically. A list of forty
    clients in name order is a list nobody reads past the first screen;
    the ones with drafts rotting and invoices overdue belong at the top.
  */
  const ranked = [...clients].sort(
    (a, b) =>
      b.waiting + b.overdueInvoices * 2 - (a.waiting + a.overdueInvoices * 2),
  );

  return (
    <>
      <PageHeader
        title="Every client"
        description="Read-only. What needs chasing, across the book."
        action={
          <Link
            href="/agency/new"
            className="inline-flex items-center justify-center rounded-full bg-ink px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-ink-soft"
          >
            Add a client
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat
          label="Clients"
          value={String(totals.clients)}
          hint={`${totals.liveClients} live`}
        />
        <Stat
          label="Drafts waiting"
          value={String(totals.waiting)}
          hint="Across everyone"
          tone={totals.waiting > 0 ? "warn" : undefined}
        />
        <Stat label="Leads this week" value={String(totals.leadsThisWeek)} />
        <Stat label="Outstanding" value={money(totals.owedPence)} hint="Their invoices" />
      </div>

      <Panel
        className="mt-6"
        title="Waiting longest"
        description="A draft nobody approves is a customer nobody answered."
      >
        {waiting.length === 0 ? (
          <Empty>Nothing waiting anywhere.</Empty>
        ) : (
          <ul>
            {waiting.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3 last:border-b-0"
              >
                <Link
                  href={`/agency/${row.tenantId}`}
                  className="shrink-0 text-[13px] font-medium text-ink hover:underline"
                >
                  {row.tenantName}
                </Link>
                <span className="min-w-0 flex-1 truncate text-[13px] text-ink-muted">
                  {row.contactName ? `${row.contactName}: ` : ""}
                  {row.body}
                </span>
                <Badge status={row.channel} />
                <span className="text-[12px] text-ink-muted">
                  {relative(row.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel className="mt-5" title="The book">
        {ranked.length === 0 ? (
          <Empty>No clients yet. Add the first one.</Empty>
        ) : (
          <ul>
            {ranked.map((client) => (
              <li key={client.id} className="border-b border-line last:border-b-0">
                <Link
                  href={`/agency/${client.id}`}
                  className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4 transition-colors hover:bg-paper-soft"
                >
                  <div className="min-w-[160px] flex-1">
                    <p className="text-[15px] font-medium text-ink">{client.name}</p>
                    <p className="mt-0.5 text-[12px] text-ink-muted">
                      {client.automationsOn} of 9 automations on
                      {client.lastActivityAt
                        ? ` · last message ${relative(client.lastActivityAt)}`
                        : " · nothing sent yet"}
                    </p>
                  </div>

                  {client.plan === "demo" ? (
                    <span className="rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-semibold text-warn">
                      Demo
                    </span>
                  ) : null}

                  <Metric
                    label="waiting"
                    value={client.waiting}
                    tone={client.waiting > 0 ? "warn" : undefined}
                    note={
                      client.oldestWaitingAt
                        ? `oldest ${relative(client.oldestWaitingAt)}`
                        : undefined
                    }
                  />
                  <Metric label="new this week" value={client.newLeadsThisWeek} />
                  <Metric
                    label="gone cold"
                    value={client.coldLeads}
                    tone={client.coldLeads > 0 ? "warn" : undefined}
                  />
                  <Metric
                    label="overdue"
                    value={client.overdueInvoices}
                    tone={client.overdueInvoices > 0 ? "bad" : undefined}
                    note={client.owedPence ? money(client.owedPence) : undefined}
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        className="mt-5"
        title="Scheduled sweeps"
        description="Shared across every client. If this is empty, nothing is running."
      >
        {sweeps.length === 0 ? (
          <Empty>The sweep has never run on this deployment.</Empty>
        ) : (
          <ul>
            {sweeps.map((sweep) => (
              <li
                key={sweep.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3 last:border-b-0"
              >
                <span className="min-w-0 flex-1 text-[13px] text-ink">
                  {sweep.source === "schedule" ? "Scheduler" : "Run by hand"}
                  <span className="text-ink-muted">
                    {sweep.error
                      ? ` — ${sweep.error}`
                      : ` — ${sweep.drafted} drafted, ${sweep.skipped} skipped`}
                  </span>
                </span>
                <span className="text-[12px] text-ink-muted">
                  {relative(sweep.createdAt)}
                </span>
                <Badge
                  status={sweep.error ? "failed" : "sent"}
                  label={sweep.error ? "failed" : "ran"}
                />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

function Metric({
  label,
  value,
  tone,
  note,
}: {
  label: string;
  value: number;
  tone?: "warn" | "bad";
  note?: string;
}) {
  return (
    <div className="w-[92px] shrink-0 text-right">
      <p
        className={`text-[18px] font-semibold tabular-nums ${
          tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "text-ink"
        }`}
      >
        {value}
      </p>
      <p className="text-[11px] text-ink-muted">{note ?? label}</p>
    </div>
  );
}
