import {
  and, asc, desc, eq, gte, isNotNull, isNull, lt, lte, ne, or, sql,
} from "drizzle-orm";
import { db } from "@/lib/db";
import {
  activities,
  automationRuns,
  automations,
  bookings,
  contacts,
  invoices,
  knowledge,
  outbox,
  templates,
  tenants,
  users,
} from "@/lib/db/schema";

/*
  Every read in this file takes a tenantId and filters on it. None of these
  decide who is allowed to ask — that is lib/auth/guards.ts, and the caller
  must have been through it first.
*/

export async function getTenant(tenantId: string) {
  const [row] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  return row ?? null;
}

export async function listContacts(tenantId: string, search?: string) {
  const term = search?.trim();
  const where = term
    ? and(
        eq(contacts.tenantId, tenantId),
        or(
          sql`${contacts.name} ilike ${"%" + term + "%"}`,
          sql`coalesce(${contacts.email}, '') ilike ${"%" + term + "%"}`,
          sql`coalesce(${contacts.phone}, '') ilike ${"%" + term + "%"}`,
        ),
      )
    : eq(contacts.tenantId, tenantId);

  return db.select().from(contacts).where(where).orderBy(desc(contacts.createdAt));
}

export async function getContact(tenantId: string, contactId: string) {
  const [row] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, contactId), eq(contacts.tenantId, tenantId)))
    .limit(1);
  return row ?? null;
}

/** The timeline, newest first. */
export async function listActivities(tenantId: string, contactId: string) {
  return db
    .select({
      id: activities.id,
      kind: activities.kind,
      body: activities.body,
      meta: activities.meta,
      createdAt: activities.createdAt,
      userName: users.name,
    })
    .from(activities)
    .leftJoin(users, eq(activities.userId, users.id))
    .where(
      and(eq(activities.tenantId, tenantId), eq(activities.contactId, contactId)),
    )
    .orderBy(desc(activities.createdAt));
}

export async function listBookings(tenantId: string) {
  return db
    .select({
      id: bookings.id,
      subject: bookings.subject,
      notes: bookings.notes,
      startsAt: bookings.startsAt,
      endsAt: bookings.endsAt,
      status: bookings.status,
      contactId: bookings.contactId,
      contactName: contacts.name,
    })
    .from(bookings)
    .leftJoin(contacts, eq(bookings.contactId, contacts.id))
    .where(eq(bookings.tenantId, tenantId))
    .orderBy(asc(bookings.startsAt));
}

export async function listInvoices(tenantId: string) {
  return db
    .select({
      id: invoices.id,
      reference: invoices.reference,
      description: invoices.description,
      amountPence: invoices.amountPence,
      currency: invoices.currency,
      status: invoices.status,
      issuedOn: invoices.issuedOn,
      dueOn: invoices.dueOn,
      paidAt: invoices.paidAt,
      chaseCount: invoices.chaseCount,
      contactId: invoices.contactId,
      contactName: contacts.name,
    })
    .from(invoices)
    .leftJoin(contacts, eq(invoices.contactId, contacts.id))
    .where(eq(invoices.tenantId, tenantId))
    .orderBy(desc(invoices.createdAt));
}

export async function listOutbox(tenantId: string) {
  return db
    .select({
      id: outbox.id,
      channel: outbox.channel,
      toAddress: outbox.toAddress,
      subject: outbox.subject,
      body: outbox.body,
      status: outbox.status,
      author: outbox.author,
      automationKey: outbox.automationKey,
      mock: outbox.mock,
      sentAt: outbox.sentAt,
      createdAt: outbox.createdAt,
      failureReason: outbox.failureReason,
      contactId: outbox.contactId,
      contactName: contacts.name,
    })
    .from(outbox)
    .leftJoin(contacts, eq(outbox.contactId, contacts.id))
    .where(eq(outbox.tenantId, tenantId))
    .orderBy(desc(outbox.createdAt))
    .limit(200);
}

export async function listAutomations(tenantId: string) {
  return db
    .select()
    .from(automations)
    .where(eq(automations.tenantId, tenantId))
    .orderBy(asc(automations.key));
}

export async function listRuns(tenantId: string, limit = 100) {
  return db
    .select({
      id: automationRuns.id,
      key: automationRuns.key,
      status: automationRuns.status,
      detail: automationRuns.detail,
      createdAt: automationRuns.createdAt,
      contactId: automationRuns.contactId,
      contactName: contacts.name,
    })
    .from(automationRuns)
    .leftJoin(contacts, eq(automationRuns.contactId, contacts.id))
    .where(eq(automationRuns.tenantId, tenantId))
    .orderBy(desc(automationRuns.createdAt))
    .limit(limit);
}

export async function listKnowledge(tenantId: string) {
  return db
    .select()
    .from(knowledge)
    .where(eq(knowledge.tenantId, tenantId))
    .orderBy(asc(knowledge.title));
}

export async function listTemplates(tenantId: string) {
  return db
    .select()
    .from(templates)
    .where(eq(templates.tenantId, tenantId))
    .orderBy(asc(templates.key));
}

/* ---- the numbers on the dashboard, and what the assistant reads ---- */

const COLD_AFTER_DAYS = 14;

export async function coldLeads(tenantId: string) {
  const cutoff = new Date(Date.now() - COLD_AFTER_DAYS * 24 * 60 * 60 * 1000);
  return db
    .select()
    .from(contacts)
    .where(
      and(
        eq(contacts.tenantId, tenantId),
        ne(contacts.stage, "won"),
        ne(contacts.stage, "lost"),
        /*
          Never contacted counts as cold once the lead itself is old
          enough. Written with drizzle's operators rather than a raw sql
          fragment: a bare `${date}` inside sql`` is bound untyped, and
          postgres.js refuses a JS Date in that position.
        */
        or(
          lt(contacts.lastContactedAt, cutoff),
          and(isNull(contacts.lastContactedAt), lt(contacts.createdAt, cutoff)),
        ),
      ),
    )
    .orderBy(asc(contacts.lastContactedAt));
}

export async function overdueInvoices(tenantId: string) {
  return db
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.tenantId, tenantId),
        eq(invoices.status, "sent"),
        isNotNull(invoices.dueOn),
        lt(invoices.dueOn, new Date()),
      ),
    )
    .orderBy(asc(invoices.dueOn));
}

/** Everything in the next 24 hours, for the dashboard and the reminder sweep. */
export async function bookingsTomorrow(tenantId: string) {
  const now = new Date();
  const until = new Date(now.getTime() + 36 * 60 * 60 * 1000);
  return db
    .select({
      id: bookings.id,
      subject: bookings.subject,
      startsAt: bookings.startsAt,
      status: bookings.status,
      contactId: bookings.contactId,
      contactName: contacts.name,
    })
    .from(bookings)
    .leftJoin(contacts, eq(bookings.contactId, contacts.id))
    .where(
      and(
        eq(bookings.tenantId, tenantId),
        ne(bookings.status, "cancelled"),
        gte(bookings.startsAt, now),
        lte(bookings.startsAt, until),
      ),
    )
    .orderBy(asc(bookings.startsAt));
}

export async function dashboardTotals(tenantId: string) {
  const [row] = await db
    .select({
      newLeads: db.$count(
        contacts,
        and(eq(contacts.tenantId, tenantId), eq(contacts.stage, "new")),
      ),
      openPipeline: sql<number>`(
        select coalesce(sum(${contacts.valuePence}), 0) from ${contacts}
        where ${contacts.tenantId} = ${tenantId}
          and ${contacts.stage} not in ('won', 'lost')
      )`.mapWith(Number),
      waitingApproval: db.$count(
        outbox,
        and(eq(outbox.tenantId, tenantId), eq(outbox.status, "draft")),
      ),
      unpaidPence: sql<number>`(
        select coalesce(sum(${invoices.amountPence}), 0) from ${invoices}
        where ${invoices.tenantId} = ${tenantId} and ${invoices.status} = 'sent'
      )`.mapWith(Number),
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);

  return (
    row ?? { newLeads: 0, openPipeline: 0, waitingApproval: 0, unpaidPence: 0 }
  );
}
