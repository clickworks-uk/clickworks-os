import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { requireTenant } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { assistantMessages } from "@/lib/db/schema";
import { bookingsTomorrow, coldLeads, overdueInvoices, listOutbox } from "@/lib/queries";
import { PageHeader } from "@/components/PageHeader";
import { Panel, Empty } from "@/components/ui";
import { assistantConfigured } from "@/lib/assistant";
import { relative } from "@/lib/format";
import { AskForm } from "./AskForm";

/*
  The assistant: what it noticed without being asked, then the conversation.

  The flags above the chat are computed from the database, not from the
  model — they are facts about the business, and they should be the same
  every time whether or not anyone has paid for a token.
*/
export default async function AssistantPage() {
  const { tenantId } = await requireTenant();
  const enabled = assistantConfigured();

  const [cold, overdue, soon, drafts, conversation] = await Promise.all([
    coldLeads(tenantId),
    overdueInvoices(tenantId),
    bookingsTomorrow(tenantId),
    listOutbox(tenantId),
    db
      .select()
      .from(assistantMessages)
      .where(eq(assistantMessages.tenantId, tenantId))
      .orderBy(asc(assistantMessages.createdAt)),
  ]);

  const waiting = drafts.filter((row) => row.status === "draft").length;

  const flags = [
    waiting > 0
      ? `${waiting} ${waiting === 1 ? "message is" : "messages are"} waiting for your approval.`
      : null,
    overdue.length
      ? `${overdue.length} ${overdue.length === 1 ? "invoice is" : "invoices are"} past the due date.`
      : null,
    cold.length
      ? `${cold.length} ${cold.length === 1 ? "lead has" : "leads have"} gone cold.`
      : null,
    soon.length
      ? `${soon.length} ${soon.length === 1 ? "booking" : "bookings"} in the next day and a half.`
      : null,
  ].filter((line): line is string => line !== null);

  return (
    <>
      <PageHeader
        title="Assistant"
        description="It reads this business's own data. It drafts; it never sends."
      />

      <Panel title="What I noticed">
        {flags.length === 0 ? (
          <Empty>Nothing is on fire.</Empty>
        ) : (
          <ul className="px-5 py-4">
            {flags.map((flag) => (
              <li
                key={flag}
                className="flex items-baseline gap-2 py-1 text-[14px] text-ink"
              >
                <span aria-hidden="true" className="text-ink-muted">
                  —
                </span>
                {flag}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel className="mt-5" title="Ask">
        <div className="px-5 py-4">
          <AskForm enabled={enabled} />
        </div>

        {!enabled ? (
          <p className="border-t border-line px-5 py-3 text-[12px] leading-relaxed text-ink-muted">
            The assistant needs an <code className="font-mono">ANTHROPIC_API_KEY</code>.
            Everything above is read straight from the database and works
            without it.
          </p>
        ) : null}
      </Panel>

      <Panel
        className="mt-5"
        title="Conversation"
        action={
          <Link href="/outbox" className="text-[13px] text-accent hover:underline">
            Outbox
          </Link>
        }
      >
        {conversation.length === 0 ? (
          <Empty>Nothing asked yet.</Empty>
        ) : (
          <ol className="space-y-4 px-5 py-4">
            {conversation.map((message) => (
              <li
                key={message.id}
                className={
                  message.role === "user"
                    ? "ml-auto max-w-[80%] rounded-2xl rounded-br-sm bg-ink px-4 py-2.5 text-[14px] leading-relaxed text-white"
                    : "mr-auto max-w-[80%] rounded-2xl rounded-bl-sm bg-paper-soft px-4 py-2.5 text-[14px] leading-relaxed text-ink"
                }
              >
                <p className="whitespace-pre-wrap">{message.content}</p>
                <p
                  className={
                    message.role === "user"
                      ? "mt-1 text-[11px] text-white/50"
                      : "mt-1 text-[11px] text-ink-muted"
                  }
                >
                  {relative(message.createdAt)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </>
  );
}
