import { and, desc, eq, gte, isNull, lt, lte, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  bookings,
  contacts,
  invoices,
  outbox,
  sweepRuns,
  tenants,
  users,
} from "@/lib/db/schema";
import { bookingValues, invoiceValues, runAutomation } from "@/lib/automations/engine";
import { MAX_CHASES } from "@/lib/invoices";
import { dateAndTime, money } from "@/lib/format";

/*
  The sweeps.

  Three of the nine workflows are not triggered by anything a person does —
  they are triggered by time passing. A reminder goes the day before, a cold
  lead is one nobody has touched in a fortnight, the owner's report is a
  Monday thing. Those need something to come round and look, which is this.

  Like everything else here, a sweep drafts. Nothing it writes is sent.

  The hard part of a daily sweep is not finding the work, it is not doing it
  twice. A booking reminder is marked on the booking itself. The others ask
  the outbox whether they already wrote to this person recently and about
  this — because a draft the owner has not got round to approving must not
  become a second identical draft tomorrow.
*/

const COLD_AFTER_DAYS = 14;
const CHASE_EVERY_DAYS = 3;
const RECENT_DRAFT_DAYS = 7;

export type SweepResult = {
  tenant: string;
  drafted: number;
  skipped: number;
  notes: string[];
};

/**
 * Has this automation already written to this contact lately?
 *
 * Counts drafts as well as sends: an unapproved draft is still a message
 * waiting to go, and writing a second one just buries the first.
 */
async function wroteRecently(
  tenantId: string,
  contactId: string,
  key: Parameters<typeof runAutomation>[0],
  days = RECENT_DRAFT_DAYS,
): Promise<boolean> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const [row] = await db
    .select({ id: outbox.id })
    .from(outbox)
    .where(
      and(
        eq(outbox.tenantId, tenantId),
        eq(outbox.contactId, contactId),
        eq(outbox.automationKey, key),
        gte(outbox.createdAt, since),
        ne(outbox.status, "discarded"),
      ),
    )
    .orderBy(desc(outbox.createdAt))
    .limit(1);
  return Boolean(row);
}

/** Reminders for anything starting in the next 36 hours. */
async function bookingReminders(tenantId: string, result: SweepResult) {
  const now = new Date();
  const until = new Date(now.getTime() + 36 * 60 * 60 * 1000);

  const due = await db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.tenantId, tenantId),
        ne(bookings.status, "cancelled"),
        gte(bookings.startsAt, now),
        lte(bookings.startsAt, until),
        // The mark on the booking is what stops a second reminder.
        isNull(bookings.reminderRunAt),
      ),
    );

  for (const booking of due) {
    if (!booking.contactId) {
      result.skipped++;
      result.notes.push(`${booking.subject}: nobody attached, no reminder.`);
      continue;
    }

    const outcome = await runAutomation("booking_reminder", {
      tenantId,
      contactId: booking.contactId,
      values: bookingValues(booking),
    });

    // Marked whatever happened: a reminder that was skipped because the
    // automation is off should not be retried every hour for a day and a half.
    await db
      .update(bookings)
      .set({ reminderRunAt: new Date() })
      .where(eq(bookings.id, booking.id));

    if (outcome.status === "drafted") {
      result.drafted++;
      result.notes.push(`Reminder for ${booking.subject}, ${dateAndTime(booking.startsAt)}.`);
    } else {
      result.skipped++;
      result.notes.push(`Reminder for ${booking.subject}: ${outcome.status}.`);
    }
  }
}

/** Anyone not contacted in a fortnight who is not already won or lost. */
async function coldLeadSweep(tenantId: string, result: SweepResult) {
  const cutoff = new Date(Date.now() - COLD_AFTER_DAYS * 24 * 60 * 60 * 1000);

  const cold = await db
    .select()
    .from(contacts)
    .where(
      and(
        eq(contacts.tenantId, tenantId),
        ne(contacts.stage, "won"),
        ne(contacts.stage, "lost"),
        lt(contacts.lastContactedAt, cutoff),
      ),
    );

  // Never-contacted leads old enough to count, which the comparison above
  // cannot see because null is not less than anything.
  const never = await db
    .select()
    .from(contacts)
    .where(
      and(
        eq(contacts.tenantId, tenantId),
        ne(contacts.stage, "won"),
        ne(contacts.stage, "lost"),
        isNull(contacts.lastContactedAt),
        lt(contacts.createdAt, cutoff),
      ),
    );

  for (const contact of [...cold, ...never]) {
    if (await wroteRecently(tenantId, contact.id, "cold_lead_reactivation", COLD_AFTER_DAYS)) {
      result.skipped++;
      continue;
    }

    const outcome = await runAutomation("cold_lead_reactivation", {
      tenantId,
      contactId: contact.id,
    });

    if (outcome.status === "drafted") {
      result.drafted++;
      result.notes.push(`Reactivation for ${contact.name}.`);
    } else {
      result.skipped++;
    }
  }
}

/** Overdue invoices, chased every few days, three times at most. */
async function invoiceChasing(tenantId: string, result: SweepResult) {
  const now = new Date();
  const chaseAfter = new Date(now.getTime() - CHASE_EVERY_DAYS * 24 * 60 * 60 * 1000);

  const overdue = await db
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.tenantId, tenantId),
        eq(invoices.status, "sent"),
        lt(invoices.dueOn, now),
      ),
    );

  for (const invoice of overdue) {
    if (!invoice.contactId) continue;
    if (invoice.chaseCount >= MAX_CHASES) {
      result.skipped++;
      continue;
    }
    if (invoice.lastChasedAt && invoice.lastChasedAt > chaseAfter) {
      result.skipped++;
      continue;
    }

    const outcome = await runAutomation("invoice_chasing", {
      tenantId,
      contactId: invoice.contactId,
      values: invoiceValues(invoice),
    });

    if (outcome.status === "drafted") {
      // Only a chase that produced something counts against the three.
      await db
        .update(invoices)
        .set({ chaseCount: invoice.chaseCount + 1, lastChasedAt: new Date() })
        .where(eq(invoices.id, invoice.id));
      result.drafted++;
      result.notes.push(
        `Chase ${invoice.chaseCount + 1} of ${MAX_CHASES} for ${invoice.reference}, ${money(invoice.amountPence, invoice.currency)}.`,
      );
    } else {
      result.skipped++;
    }
  }
}

/**
 * Has the owner's report gone out this week already?
 *
 * The other guards ask "did we write to this contact", which cannot see
 * this one: the report has no contact, it goes to the owner. So it asks
 * the same question of the tenant instead.
 */
async function reportedThisWeek(tenantId: string): Promise<boolean> {
  const since = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
  const [row] = await db
    .select({ id: outbox.id })
    .from(outbox)
    .where(
      and(
        eq(outbox.tenantId, tenantId),
        eq(outbox.automationKey, "weekly_owner_report"),
        gte(outbox.createdAt, since),
        ne(outbox.status, "discarded"),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** Monday's summary, to the owner rather than to a customer. */
async function weeklyReport(tenantId: string, result: SweepResult) {
  if (await reportedThisWeek(tenantId)) {
    result.skipped++;
    return;
  }

  const [owner] = await db
    .select()
    .from(users)
    .where(and(eq(users.tenantId, tenantId), eq(users.role, "owner")))
    .limit(1);

  if (!owner) {
    result.skipped++;
    result.notes.push("No owner to report to.");
    return;
  }

  const week = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const newLeads = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.tenantId, tenantId), gte(contacts.createdAt, week)));

  const waiting = await db
    .select({ id: outbox.id })
    .from(outbox)
    .where(and(eq(outbox.tenantId, tenantId), eq(outbox.status, "draft")));

  const unpaid = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.tenantId, tenantId), eq(invoices.status, "sent")));

  const owed = unpaid.reduce((sum, row) => sum + row.amountPence, 0);

  const summary = [
    `${newLeads.length} new ${newLeads.length === 1 ? "enquiry" : "enquiries"} this week.`,
    `${waiting.length} ${waiting.length === 1 ? "message" : "messages"} waiting for your approval.`,
    `${money(owed)} outstanding across ${unpaid.length} ${unpaid.length === 1 ? "invoice" : "invoices"}.`,
  ].join("\n");

  const outcome = await runAutomation("weekly_owner_report", {
    tenantId,
    toAddress: owner.email,
    values: { summary },
  });

  if (outcome.status === "drafted") {
    result.drafted++;
    result.notes.push("Weekly report drafted.");
  } else {
    result.skipped++;
  }
}

/**
 * Runs the daily sweeps for one business.
 *
 * `includeWeekly` is passed in rather than worked out here, so the caller
 * decides what day it is — which makes this testable on a Tuesday.
 */
export async function sweepTenant(
  tenantId: string,
  tenantName: string,
  includeWeekly: boolean,
): Promise<SweepResult> {
  const result: SweepResult = { tenant: tenantName, drafted: 0, skipped: 0, notes: [] };

  await bookingReminders(tenantId, result);
  await coldLeadSweep(tenantId, result);
  await invoiceChasing(tenantId, result);
  if (includeWeekly) await weeklyReport(tenantId, result);

  return result;
}

/**
 * Every business on this deployment, and a record that it happened.
 *
 * The record is the point: a sweep that finds nothing writes no
 * automation runs, so without this a quiet morning and a scheduler that
 * never fired look exactly the same from the outside.
 */
export async function sweepAll(
  includeWeekly: boolean,
  source: string,
): Promise<SweepResult[]> {
  const all = await db.select({ id: tenants.id, name: tenants.name }).from(tenants);
  const results: SweepResult[] = [];

  try {
    for (const tenant of all) {
      results.push(await sweepTenant(tenant.id, tenant.name, includeWeekly));
    }
  } catch (error) {
    await db.insert(sweepRuns).values({
      source,
      tenantsSwept: results.length,
      drafted: results.reduce((sum, r) => sum + r.drafted, 0),
      skipped: results.reduce((sum, r) => sum + r.skipped, 0),
      includedWeekly: includeWeekly,
      error: error instanceof Error ? error.message : "The sweep threw.",
    });
    throw error;
  }

  await db.insert(sweepRuns).values({
    source,
    tenantsSwept: results.length,
    drafted: results.reduce((sum, r) => sum + r.drafted, 0),
    skipped: results.reduce((sum, r) => sum + r.skipped, 0),
    includedWeekly: includeWeekly,
  });

  return results;
}

/** The last few invocations, for the Automations page. */
export async function recentSweeps(limit = 5) {
  return db
    .select()
    .from(sweepRuns)
    .orderBy(desc(sweepRuns.createdAt))
    .limit(limit);
}

/** Monday, in Europe/London rather than in whatever zone the server is in. */
export function isMonday(now = new Date()): boolean {
  const london = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    timeZone: "Europe/London",
  }).format(now);
  return london === "Mon";
}
