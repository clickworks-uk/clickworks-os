import Link from "next/link";
import { requireTenant } from "@/lib/auth/guards";
import { listOutbox, listRuns } from "@/lib/queries";
import { PageHeader } from "@/components/PageHeader";
import { Panel, Empty, Badge } from "@/components/ui";
import { relative, AUTOMATION_LABELS } from "@/lib/format";
import { MessageActions } from "./MessageActions";

/*
  The approval queue, and the log underneath it.

  This screen is the rule made visible: an automation writes, a person
  releases. Everything here is a fully-formed message — the same words,
  recipient and timing a live send would use.
*/
export default async function OutboxPage() {
  const { tenantId } = await requireTenant();
  const [messages, runs] = await Promise.all([
    listOutbox(tenantId),
    listRuns(tenantId, 60),
  ]);

  const waiting = messages.filter((m) => m.status === "draft");
  const done = messages.filter((m) => m.status !== "draft");

  return (
    <>
      <PageHeader
        title="Outbox"
        description="Nothing leaves here without you."
      />

      <Panel
        title="Waiting for approval"
        description={`${waiting.length} ${waiting.length === 1 ? "draft" : "drafts"}.`}
      >
        {waiting.length === 0 ? (
          <Empty>Nothing waiting.</Empty>
        ) : (
          <ul>
            {waiting.map((message) => (
              <li key={message.id} className="border-b border-line px-5 py-4 last:border-b-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-[14px] font-medium text-ink">
                    {message.contactId && message.contactName ? (
                      <Link href={`/contacts/${message.contactId}`} className="hover:underline">
                        {message.contactName}
                      </Link>
                    ) : (
                      message.toAddress
                    )}
                  </span>
                  <Badge status={message.channel} />
                  {message.automationKey ? (
                    <span className="text-[12px] text-ink-muted">
                      {AUTOMATION_LABELS[message.automationKey]}
                    </span>
                  ) : null}
                  {message.mock ? (
                    <span className="rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-semibold text-warn">
                      Mocked channel
                    </span>
                  ) : null}
                </div>

                <p className="mt-0.5 text-[12px] text-ink-muted">
                  To {message.toAddress} · drafted {relative(message.createdAt)}
                </p>

                {message.subject ? (
                  <p className="mt-2 text-[13px] font-medium text-ink">
                    {message.subject}
                  </p>
                ) : null}
                <p className="mt-1 whitespace-pre-wrap rounded-xl bg-paper-soft px-4 py-3 text-[14px] leading-relaxed text-ink">
                  {message.body}
                </p>

                <MessageActions messageId={message.id} />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel className="mt-5" title="Already dealt with">
        {done.length === 0 ? (
          <Empty>Nothing yet.</Empty>
        ) : (
          <ul>
            {done.slice(0, 25).map((message) => (
              <li
                key={message.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] text-ink">
                    {message.contactName ?? message.toAddress}
                  </p>
                  <p className="mt-0.5 line-clamp-1 text-[12px] text-ink-muted">
                    {message.body}
                  </p>
                </div>
                {message.mock && message.status === "sent" ? (
                  <span className="text-[11px] font-semibold text-warn">mocked</span>
                ) : null}
                <span className="text-[12px] text-ink-muted">
                  {relative(message.sentAt ?? message.createdAt)}
                </span>
                <Badge status={message.status} />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        className="mt-5"
        title="Automation log"
        description="Every run, including the ones that chose to do nothing."
      >
        {runs.length === 0 ? (
          <Empty>No automation has run yet.</Empty>
        ) : (
          <ul>
            {runs.map((run) => (
              <li
                key={run.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-ink">
                    {AUTOMATION_LABELS[run.key] ?? run.key}
                    {run.contactName ? (
                      <span className="font-normal text-ink-muted"> · {run.contactName}</span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-[12px] text-ink-muted">{run.detail}</p>
                </div>
                <span className="text-[12px] text-ink-muted">
                  {relative(run.createdAt)}
                </span>
                <Badge status={run.status} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
