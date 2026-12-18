import Link from "next/link";
import { requireTenant } from "@/lib/auth/guards";
import { listContacts } from "@/lib/queries";
import { PageHeader } from "@/components/PageHeader";
import { Panel, Empty, Badge, INPUT, BUTTON } from "@/components/ui";
import { money, relative, STAGE_LABELS } from "@/lib/format";
import { addContact } from "./actions";

const STAGES = ["new", "contacted", "booked", "quoted", "won", "lost"] as const;

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { tenantId } = await requireTenant();
  const { q } = await searchParams;
  const rows = await listContacts(tenantId, q);

  // The board counts come from the rows already fetched rather than six
  // more queries: the list is one business's contacts, not a million.
  const counts = new Map(STAGES.map((s) => [s, 0]));
  for (const row of rows) counts.set(row.stage, (counts.get(row.stage) ?? 0) + 1);

  return (
    <>
      <PageHeader
        title="Contacts"
        description={`${rows.length} ${rows.length === 1 ? "person" : "people"}${q ? ` matching “${q}”` : ""}.`}
        action={
          <Link href="/contacts/import" className="text-[13px] text-accent hover:underline">
            Import a list
          </Link>
        }
      />

      {/* The pipeline at a glance, before the list of names. */}
      <ul className="mb-5 grid grid-cols-3 gap-3 sm:grid-cols-6">
        {STAGES.map((stage) => (
          <li
            key={stage}
            className="rounded-xl border border-line bg-paper px-3 py-2.5 text-center"
          >
            <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              {STAGE_LABELS[stage]}
            </p>
            <p className="mt-0.5 text-[20px] font-semibold tracking-tight text-ink">
              {counts.get(stage) ?? 0}
            </p>
          </li>
        ))}
      </ul>

      <Panel
        title="Everyone"
        action={
          <form className="flex gap-2">
            <label className="sr-only" htmlFor="q">
              Search contacts
            </label>
            <input
              id="q"
              name="q"
              defaultValue={q ?? ""}
              placeholder="Search name, email, phone"
              className="w-[220px] rounded-xl border border-line bg-paper px-3.5 py-1.5 text-[13px] text-ink outline-none focus:border-accent"
            />
          </form>
        }
      >
        {rows.length === 0 ? (
          <Empty>
            {q ? "Nobody matches that search." : "No contacts yet."}
          </Empty>
        ) : (
          <ul>
            {rows.map((contact) => (
              <li key={contact.id} className="border-b border-line last:border-b-0">
                <Link
                  href={`/contacts/${contact.id}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 transition-colors hover:bg-paper-soft"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-ink">{contact.name}</p>
                    <p className="mt-0.5 text-[12px] text-ink-muted">
                      {[contact.phone, contact.email].filter(Boolean).join(" · ") ||
                        "No contact details"}
                      {contact.source ? ` · ${contact.source}` : ""}
                    </p>
                  </div>
                  {contact.valuePence ? (
                    <span className="text-[14px] text-ink">
                      {money(contact.valuePence)}
                    </span>
                  ) : null}
                  <span className="text-[12px] text-ink-muted">
                    {contact.lastContactedAt
                      ? relative(contact.lastContactedAt)
                      : "never contacted"}
                  </span>
                  <Badge status={contact.stage} label={STAGE_LABELS[contact.stage]} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel className="mt-5" title="Add someone">
        <form action={addContact} className="flex flex-wrap gap-3 px-5 py-4">
          <label className="min-w-[160px] flex-1">
            <span className="sr-only">Name</span>
            <input name="name" required placeholder="Name" className={INPUT} />
          </label>
          <label className="min-w-[160px] flex-1">
            <span className="sr-only">Phone</span>
            <input name="phone" placeholder="Phone" className={INPUT} />
          </label>
          <label className="min-w-[160px] flex-1">
            <span className="sr-only">Email</span>
            <input name="email" type="email" placeholder="Email" className={INPUT} />
          </label>
          <button type="submit" className={BUTTON}>
            Add
          </button>
        </form>
      </Panel>
    </>
  );
}
