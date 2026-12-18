import Link from "next/link";
import { requireTenant } from "@/lib/auth/guards";
import { listContacts, listInvoices } from "@/lib/queries";
import { PageHeader } from "@/components/PageHeader";
import { Panel, Empty, Badge, Stat, INPUT, BUTTON, BUTTON_QUIET } from "@/components/ui";
import { money, shortDate } from "@/lib/format";
import { chaseInvoice, createInvoice, issueInvoice, markPaid } from "./actions";
import { MAX_CHASES } from "@/lib/invoices";

export default async function InvoicesPage() {
  const { tenantId } = await requireTenant();
  const [rows, people] = await Promise.all([
    listInvoices(tenantId),
    listContacts(tenantId),
  ]);

  const now = Date.now();
  const outstanding = rows.filter((row) => row.status === "sent");
  const owed = outstanding.reduce((sum, row) => sum + row.amountPence, 0);
  const overdue = outstanding.filter(
    (row) => row.dueOn && row.dueOn.getTime() < now,
  );
  const paidThisYear = rows
    .filter(
      (row) =>
        row.status === "paid" &&
        row.paidAt &&
        row.paidAt.getFullYear() === new Date().getFullYear(),
    )
    .reduce((sum, row) => sum + row.amountPence, 0);

  return (
    <>
      <PageHeader title="Invoices" description="What is owed, and what has landed." />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat
          label="Outstanding"
          value={money(owed)}
          hint={`${outstanding.length} unpaid`}
          tone={overdue.length ? "bad" : undefined}
        />
        <Stat
          label="Overdue"
          value={String(overdue.length)}
          hint={overdue.length ? "Past the due date" : "Nothing late"}
          tone={overdue.length ? "bad" : undefined}
        />
        <Stat
          label="Paid this year"
          value={money(paidThisYear)}
          hint={String(new Date().getFullYear())}
        />
      </div>

      <Panel className="mt-6" title="Raise an invoice">
        <form action={createInvoice} className="flex flex-wrap gap-3 px-5 py-4">
          <label className="min-w-[180px] flex-[2]">
            <span className="sr-only">What it is for</span>
            <input name="description" required placeholder="What it is for" className={INPUT} />
          </label>
          <label className="min-w-[160px] flex-1">
            <span className="sr-only">Who it is for</span>
            <select name="contactId" className={INPUT} defaultValue="">
              <option value="">Nobody in particular</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-[110px] flex-1">
            <span className="sr-only">Amount in pounds</span>
            <input name="amount" type="number" min="0" step="0.01" required placeholder="£" className={INPUT} />
          </label>
          <label className="min-w-[150px] flex-1">
            <span className="sr-only">Due date</span>
            <input name="dueOn" type="date" className={INPUT} />
          </label>
          <button type="submit" className={BUTTON}>
            Raise
          </button>
        </form>
      </Panel>

      <Panel className="mt-5" title="All invoices">
        {rows.length === 0 ? (
          <Empty>Nothing raised yet.</Empty>
        ) : (
          <ul>
            {rows.map((invoice) => {
              const late =
                invoice.status === "sent" &&
                invoice.dueOn &&
                invoice.dueOn.getTime() < now;

              return (
                <li
                  key={invoice.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-5 py-3.5 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-ink">
                      {invoice.description}
                    </p>
                    <p className="mt-0.5 text-[12px] text-ink-muted">
                      {invoice.reference}
                      {invoice.contactId && invoice.contactName ? (
                        <>
                          {" · "}
                          <Link
                            href={`/contacts/${invoice.contactId}`}
                            className="hover:text-ink hover:underline"
                          >
                            {invoice.contactName}
                          </Link>
                        </>
                      ) : null}
                      {invoice.dueOn ? (
                        <span className={late ? "text-bad" : undefined}>
                          {" · "}
                          {late ? "overdue since" : "due"} {shortDate(invoice.dueOn)}
                        </span>
                      ) : null}
                      {invoice.chaseCount > 0 ? (
                        <> · chased {invoice.chaseCount}×</>
                      ) : null}
                    </p>
                  </div>

                  <span className="text-[14px] font-medium text-ink">
                    {money(invoice.amountPence, invoice.currency)}
                  </span>
                  <Badge status={invoice.status} />

                  {invoice.status === "draft" ? (
                    <form action={issueInvoice}>
                      <input type="hidden" name="invoiceId" value={invoice.id} />
                      <button type="submit" className={BUTTON_QUIET}>
                        Send
                      </button>
                    </form>
                  ) : null}

                  {invoice.status === "sent" ? (
                    <>
                      {invoice.contactId && invoice.chaseCount < MAX_CHASES ? (
                        <form action={chaseInvoice}>
                          <input type="hidden" name="invoiceId" value={invoice.id} />
                          <button type="submit" className={BUTTON_QUIET}>
                            Chase
                          </button>
                        </form>
                      ) : null}
                      <form action={markPaid}>
                        <input type="hidden" name="invoiceId" value={invoice.id} />
                        <button type="submit" className={BUTTON_QUIET}>
                          Mark paid
                        </button>
                      </form>
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        <p className="border-t border-line px-5 py-3 text-[12px] leading-relaxed text-ink-muted">
          Chasing drafts a message and stops after {MAX_CHASES}. Collecting the
          money is a payment provider, which is not connected yet.
        </p>
      </Panel>
    </>
  );
}
