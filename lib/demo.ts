import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { activities, bookings, contacts, invoices, tenants } from "@/lib/db/schema";
import { createLead } from "@/lib/leads";
import { bookingValues, runAutomation } from "@/lib/automations/engine";
import { approveAndSend } from "@/lib/outbox";
import { dateAndTime, money } from "@/lib/format";

/*
  The demo scenario.

  It plays the whole story through the real code: a lead arrives, the
  follow-up is drafted and approved, a booking is made and confirmed, the
  reminder goes, the job is marked done, the review is asked for, the
  invoice is raised and paid. Nothing here is special-cased — every step
  calls the same function the live app calls, so what a client watches is
  what their own business would do.

  Two guards. It refuses to run on anything but a demo tenant, so this can
  never be pointed at a real customer list. And the approvals it performs
  are recorded against the person who pressed the button: they pressed it,
  so they approved the batch. Every channel is mocked, so nothing leaves.
*/

export type Step = { at: string; what: string };

export async function runScenario(
  tenantId: string,
  userId: string,
): Promise<{ ok: boolean; steps: Step[]; error?: string }> {
  const [tenant] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);

  if (!tenant) return { ok: false, steps: [], error: "Unknown business." };
  if (tenant.plan !== "demo") {
    return {
      ok: false,
      steps: [],
      error: "The scenario only runs on a demo business, never a real one.",
    };
  }

  const steps: Step[] = [];
  const note = (what: string) =>
    steps.push({ at: new Date().toLocaleTimeString("en-GB"), what });

  /* 1. The enquiry arrives. */
  const stamp = new Date().toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const lead = await createLead(tenantId, {
    name: `Demo Customer ${stamp}`,
    phone: "+447700900500",
    email: "demo.customer@example.com",
    message: "Brakes grinding on a 2019 Focus. Can you look at it this week?",
    source: "Website enquiry",
  });
  if (!lead.ok) return { ok: false, steps, error: lead.error };
  note("A new enquiry came in from the website.");
  note(lead.followUp);

  /* 2. The owner approves the instant follow-up. */
  await approveLatest(tenantId, userId, note, "the follow-up");

  /* 3. They book in. */
  const startsAt = new Date(Date.now() + 26 * 60 * 60 * 1000);
  const [booking] = await db
    .insert(bookings)
    .values({
      tenantId,
      contactId: lead.contactId,
      subject: "Front brakes — Focus",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 90 * 60 * 1000),
      status: "confirmed",
    })
    .returning();

  await db.insert(activities).values({
    tenantId,
    contactId: lead.contactId,
    kind: "booking",
    body: `Booked in for ${dateAndTime(startsAt)}.`,
    userId,
  });
  await db
    .update(contacts)
    .set({ stage: "booked", valuePence: 21000 })
    .where(eq(contacts.id, lead.contactId));
  note(`Booked in for ${dateAndTime(startsAt)}.`);

  await runAutomation("booking_confirmation", {
    tenantId,
    contactId: lead.contactId,
    values: bookingValues(booking),
  });
  await approveLatest(tenantId, userId, note, "the booking confirmation");

  /* 4. The reminder the day before. */
  await runAutomation("booking_reminder", {
    tenantId,
    contactId: lead.contactId,
    values: bookingValues(booking),
  });
  await approveLatest(tenantId, userId, note, "the reminder");

  /* 5. Job done, so the review is asked for. */
  await db
    .update(bookings)
    .set({ status: "completed" })
    .where(eq(bookings.id, booking.id));
  note("Job marked done.");

  await runAutomation("review_request", {
    tenantId,
    contactId: lead.contactId,
    values: bookingValues(booking),
  });
  await approveLatest(tenantId, userId, note, "the review request");

  /* 6. The invoice, raised and paid. */
  const [invoice] = await db
    .insert(invoices)
    .values({
      tenantId,
      contactId: lead.contactId,
      reference: `DEMO-${Date.now().toString().slice(-4)}`,
      description: "Front brake pads and discs, Focus",
      amountPence: 21000,
      status: "sent",
      issuedOn: new Date(),
      dueOn: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    })
    .returning();
  note(`Invoice raised for ${money(invoice.amountPence)}.`);

  await db
    .update(invoices)
    .set({ status: "paid", paidAt: new Date() })
    .where(eq(invoices.id, invoice.id));
  await db
    .update(contacts)
    .set({ stage: "won" })
    .where(eq(contacts.id, lead.contactId));
  await db.insert(activities).values({
    tenantId,
    contactId: lead.contactId,
    kind: "invoice",
    body: `${invoice.reference} paid — ${money(invoice.amountPence)}.`,
    userId,
  });
  note("Invoice paid. The lead is now Won.");

  return { ok: true, steps };
}

/** The id of the newest draft, which is the one just written. */
async function latestDraft(tenantId: string): Promise<string | null> {
  const rows = await db.query.outbox.findMany({
    where: (table, { and, eq: equals }) =>
      and(equals(table.tenantId, tenantId), equals(table.status, "draft")),
    orderBy: (table, { desc }) => desc(table.createdAt),
    limit: 1,
  });
  return rows[0]?.id ?? null;
}

async function approveLatest(
  tenantId: string,
  userId: string,
  note: (what: string) => void,
  what: string,
): Promise<void> {
  const id = await latestDraft(tenantId);
  if (!id) {
    note(`Nothing was drafted for ${what} — check the automation is on.`);
    return;
  }
  const sent = await approveAndSend(tenantId, userId, id);
  note(
    sent.ok
      ? `You approved ${what}. Recorded as sent — the channel is mocked.`
      : `${what} could not go: ${sent.reason}`,
  );
}
