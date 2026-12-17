import { notFound } from "next/navigation";
import { requireTenant } from "@/lib/auth/guards";
import { getContact, listActivities } from "@/lib/queries";
import { PageHeader } from "@/components/PageHeader";
import { Panel, Empty, Badge, INPUT, BUTTON, BUTTON_QUIET } from "@/components/ui";
import { money, relative, shortDate, STAGE_LABELS } from "@/lib/format";
import { addNote, setStage, setValue } from "../actions";

const STAGES = ["new", "contacted", "booked", "quoted", "won", "lost"] as const;

const KIND_LABELS: Record<string, string> = {
  note: "Note",
  stage_change: "Stage",
  message_out: "Sent",
  message_in: "Received",
  booking: "Booking",
  invoice: "Invoice",
  automation: "Automation",
  assistant: "Assistant",
};

export default async function ContactPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { tenantId } = await requireTenant();
  const { id } = await params;

  const contact = await getContact(tenantId, id);
  if (!contact) notFound();

  const timeline = await listActivities(tenantId, id);

  return (
    <>
      <PageHeader
        title={contact.name}
        description={
          [contact.phone, contact.email].filter(Boolean).join(" · ") ||
          "No contact details"
        }
        breadcrumb={[{ label: "Contacts", href: "/contacts" }]}
        action={<Badge status={contact.stage} label={STAGE_LABELS[contact.stage]} />}
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-5">
          <Panel title="Timeline" description="Everything that has happened, newest first.">
            {timeline.length === 0 ? (
              <Empty>Nothing yet.</Empty>
            ) : (
              <ol>
                {timeline.map((entry) => (
                  <li
                    key={entry.id}
                    className="border-b border-line px-5 py-3.5 last:border-b-0"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                        {KIND_LABELS[entry.kind] ?? entry.kind}
                      </span>
                      <span className="text-[12px] text-ink-muted">
                        {relative(entry.createdAt)}
                        {entry.userName ? ` · ${entry.userName}` : ""}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed text-ink">
                      {entry.body}
                    </p>
                  </li>
                ))}
              </ol>
            )}

            <form action={addNote} className="flex gap-3 border-t border-line px-5 py-4">
              <input type="hidden" name="contactId" value={contact.id} />
              <label className="flex-1">
                <span className="sr-only">Add a note</span>
                <input name="body" required placeholder="Add a note" className={INPUT} />
              </label>
              <button type="submit" className={BUTTON}>
                Add
              </button>
            </form>
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Stage">
            <form action={setStage} className="flex flex-wrap gap-2 px-5 py-4">
              <input type="hidden" name="contactId" value={contact.id} />
              <label className="sr-only" htmlFor="stage">
                Stage
              </label>
              <select
                id="stage"
                name="stage"
                defaultValue={contact.stage}
                className="flex-1 rounded-xl border border-line bg-paper px-3 py-2 text-[14px] text-ink"
              >
                {STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {STAGE_LABELS[stage]}
                  </option>
                ))}
              </select>
              <button type="submit" className={BUTTON_QUIET}>
                Save
              </button>
            </form>
            <p className="border-t border-line px-5 py-3 text-[12px] leading-relaxed text-ink-muted">
              Moving someone to Quoted drafts a follow-up. It waits in the
              Outbox until you approve it.
            </p>
          </Panel>

          <Panel title="Job value">
            <form action={setValue} className="flex gap-2 px-5 py-4">
              <input type="hidden" name="contactId" value={contact.id} />
              <label className="flex-1">
                <span className="sr-only">Value in pounds</span>
                <input
                  name="value"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={
                    contact.valuePence ? (contact.valuePence / 100).toFixed(2) : ""
                  }
                  placeholder="£"
                  className={INPUT}
                />
              </label>
              <button type="submit" className={BUTTON_QUIET}>
                Save
              </button>
            </form>
          </Panel>

          <Panel title="Details">
            <dl className="space-y-3 px-5 py-4 text-[13px]">
              <Row label="Source" value={contact.source ?? "—"} />
              <Row
                label="Value"
                value={contact.valuePence ? money(contact.valuePence) : "—"}
              />
              <Row
                label="Last contacted"
                value={
                  contact.lastContactedAt
                    ? relative(contact.lastContactedAt)
                    : "Never"
                }
              />
              <Row label="Added" value={shortDate(contact.createdAt)} />
            </dl>
            {contact.notes ? (
              <p className="border-t border-line px-5 py-3 text-[13px] leading-relaxed text-ink-muted">
                {contact.notes}
              </p>
            ) : null}
          </Panel>
        </div>
      </div>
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
