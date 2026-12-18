import { and, asc, desc, eq, gte, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { toDate } from "@/lib/format";
import {
  automations,
  bookings,
  contacts,
  invoices,
  outbox,
  sweepRuns,
  tenants,
  users,
} from "@/lib/db/schema";

/*
  The agency view: every client at once.

  Read-only, on purpose. These queries are not filtered to one tenant —
  that is the whole point of them — so the only guard between this and a
  client's data is lib/auth/guards.ts, and the way to keep that guard
  honest is for nothing here to be able to write. There is no update, no
  insert and no delete in this file, and there should never be one.

  Helping a client therefore means telling them what to do, or signing in
  as them with their knowledge. It does not mean reaching into their
  outbox from here and approving something on their behalf.
*/

const COLD_AFTER_DAYS = 14;

export type ClientSummary = {
  id: string;
  name: string;
  slug: string;
  plan: string;
  /** Drafts nobody has approved. The number that most often means trouble. */
  waiting: number;
  oldestWaitingAt: Date | null;
  newLeadsThisWeek: number;
  coldLeads: number;
  overdueInvoices: number;
  owedPence: number;
  bookingsAhead: number;
  automationsOn: number;
  lastActivityAt: Date | null;
};

/**
 * Every client, with the handful of numbers worth scanning down a list.
 *
 * Built from a few grouped queries merged in memory rather than
 * correlated subqueries in a raw `sql` template. Two reasons, both learnt
 * the hard way: a raw template renders a column with no table prefix, so
 * `${tenants.id}` inside one becomes `"id"` and resolves against whatever
 * table the subquery is selecting from; and a JavaScript Date
 * interpolated into one is bound untyped, which postgres.js refuses
 * outright. drizzle's own operators get both right.
 *
 * It is also fewer round trips: five queries for forty clients rather
 * than four hundred.
 */
export async function clientSummaries(): Promise<ClientSummary[]> {
  const week = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const cold = new Date(Date.now() - COLD_AFTER_DAYS * 24 * 60 * 60 * 1000);
  const now = new Date();

  const [all, drafts, leads, stale, money_, late, diary, autos] = await Promise.all([
    db
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        plan: tenants.plan,
      })
      .from(tenants)
      // Clickworks' own row is not a client and must never be listed as one.
      .where(ne(tenants.plan, "agency"))
      .orderBy(asc(tenants.name)),

    db
      .select({
        tenantId: outbox.tenantId,
        waiting: sql<number>`count(*)`.mapWith(Number),
        // Asserted as unknown and coerced below: see toDate.
        oldest: sql<string | null>`min(${outbox.createdAt})`,
      })
      .from(outbox)
      .where(eq(outbox.status, "draft"))
      .groupBy(outbox.tenantId),

    db
      .select({
        tenantId: contacts.tenantId,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(contacts)
      .where(gte(contacts.createdAt, week))
      .groupBy(contacts.tenantId),

    db
      .select({
        tenantId: contacts.tenantId,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(contacts)
      .where(
        and(
          ne(contacts.stage, "won"),
          ne(contacts.stage, "lost"),
          or(
            lt(contacts.lastContactedAt, cold),
            and(isNull(contacts.lastContactedAt), lt(contacts.createdAt, cold)),
          ),
        ),
      )
      .groupBy(contacts.tenantId),

    /*
      Owed and overdue are two queries rather than one with a FILTER: the
      filter's comparison needs a date, and a Date interpolated into a raw
      sql fragment is bound untyped, which postgres.js refuses. Putting
      the comparison in a drizzle `where` types it properly.
    */
    db
      .select({
        tenantId: invoices.tenantId,
        owed: sql<number>`coalesce(sum(${invoices.amountPence}), 0)`.mapWith(Number),
      })
      .from(invoices)
      .where(eq(invoices.status, "sent"))
      .groupBy(invoices.tenantId),

    db
      .select({
        tenantId: invoices.tenantId,
        overdue: sql<number>`count(*)`.mapWith(Number),
      })
      .from(invoices)
      .where(and(eq(invoices.status, "sent"), lt(invoices.dueOn, now)))
      .groupBy(invoices.tenantId),

    db
      .select({
        tenantId: bookings.tenantId,
        ahead: sql<number>`count(*)`.mapWith(Number),
      })
      .from(bookings)
      .where(and(ne(bookings.status, "cancelled"), gte(bookings.startsAt, now)))
      .groupBy(bookings.tenantId),

    db
      .select({
        tenantId: automations.tenantId,
        on: sql<number>`count(*)`.mapWith(Number),
      })
      .from(automations)
      .where(eq(automations.enabled, true))
      .groupBy(automations.tenantId),
  ]);

  // Last message of any kind, for "is anything happening here at all".
  const activity = await db
    .select({
      tenantId: outbox.tenantId,
      last: sql<string | null>`max(${outbox.createdAt})`,
    })
    .from(outbox)
    .groupBy(outbox.tenantId);

  const by = <T extends { tenantId: string }>(rows: T[]) =>
    new Map(rows.map((row) => [row.tenantId, row]));

  const draftsBy = by(drafts);
  const leadsBy = by(leads);
  const staleBy = by(stale);
  const moneyBy = by(money_);
  const lateBy = by(late);
  const diaryBy = by(diary);
  const autosBy = by(autos);
  const activityBy = by(activity);

  return all.map((tenant) => ({
    ...tenant,
    waiting: draftsBy.get(tenant.id)?.waiting ?? 0,
    oldestWaitingAt: toDate(draftsBy.get(tenant.id)?.oldest),
    newLeadsThisWeek: leadsBy.get(tenant.id)?.count ?? 0,
    coldLeads: staleBy.get(tenant.id)?.count ?? 0,
    overdueInvoices: lateBy.get(tenant.id)?.overdue ?? 0,
    owedPence: moneyBy.get(tenant.id)?.owed ?? 0,
    bookingsAhead: diaryBy.get(tenant.id)?.ahead ?? 0,
    automationsOn: autosBy.get(tenant.id)?.on ?? 0,
    lastActivityAt: toDate(activityBy.get(tenant.id)?.last),
  }));
}

/** One client, read-only, for the agency's detail page. */
export async function clientDetail(tenantId: string) {
  const [tenant] = await db
    .select()
    .from(tenants)
    .where(and(eq(tenants.id, tenantId), ne(tenants.plan, "agency")))
    .limit(1);
  if (!tenant) return null;

  const cold = new Date(Date.now() - COLD_AFTER_DAYS * 24 * 60 * 60 * 1000);

  const [people, waiting, overdue, stale, team] = await Promise.all([
    db
      .select({ stage: contacts.stage, count: sql<number>`count(*)`.mapWith(Number) })
      .from(contacts)
      .where(eq(contacts.tenantId, tenantId))
      .groupBy(contacts.stage),

    db
      .select({
        id: outbox.id,
        channel: outbox.channel,
        body: outbox.body,
        automationKey: outbox.automationKey,
        createdAt: outbox.createdAt,
        contactName: contacts.name,
      })
      .from(outbox)
      .leftJoin(contacts, eq(outbox.contactId, contacts.id))
      .where(and(eq(outbox.tenantId, tenantId), eq(outbox.status, "draft")))
      .orderBy(asc(outbox.createdAt))
      .limit(20),

    db
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.tenantId, tenantId),
          eq(invoices.status, "sent"),
          lt(invoices.dueOn, new Date()),
        ),
      )
      .orderBy(asc(invoices.dueOn))
      .limit(20),

    db
      .select()
      .from(contacts)
      .where(
        and(
          eq(contacts.tenantId, tenantId),
          ne(contacts.stage, "won"),
          ne(contacts.stage, "lost"),
          or(
            lt(contacts.lastContactedAt, cold),
            and(isNull(contacts.lastContactedAt), lt(contacts.createdAt, cold)),
          ),
        ),
      )
      .orderBy(asc(contacts.lastContactedAt))
      .limit(20),

    db
      .select({ id: users.id, name: users.name, email: users.email, role: users.role })
      .from(users)
      .where(eq(users.tenantId, tenantId)),
  ]);

  return { tenant, people, waiting, overdue, stale, team };
}

/** Did the scheduler run, and what did it do? Shared across all clients. */
export async function lastSweeps(limit = 5) {
  return db
    .select()
    .from(sweepRuns)
    .orderBy(desc(sweepRuns.createdAt))
    .limit(limit);
}

/** Headline numbers across the whole book of clients. */
export async function agencyTotals() {
  const week = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [books, live, waiting, leads, owed] = await Promise.all([
    db.$count(tenants, ne(tenants.plan, "agency")),
    db.$count(tenants, eq(tenants.plan, "live")),
    db.$count(outbox, eq(outbox.status, "draft")),
    db.$count(contacts, gte(contacts.createdAt, week)),
    db
      .select({
        total: sql<number>`coalesce(sum(${invoices.amountPence}), 0)`.mapWith(Number),
      })
      .from(invoices)
      .where(eq(invoices.status, "sent")),
  ]);

  return {
    clients: books,
    liveClients: live,
    waiting,
    leadsThisWeek: leads,
    owedPence: owed[0]?.total ?? 0,
  };
}

/** Drafts waiting longest, across every client. The agency's to-chase list. */
export async function oldestWaiting(limit = 10) {
  return db
    .select({
      id: outbox.id,
      channel: outbox.channel,
      body: outbox.body,
      createdAt: outbox.createdAt,
      tenantId: outbox.tenantId,
      tenantName: tenants.name,
      contactName: contacts.name,
    })
    .from(outbox)
    .innerJoin(tenants, eq(outbox.tenantId, tenants.id))
    .leftJoin(contacts, eq(outbox.contactId, contacts.id))
    .where(and(eq(outbox.status, "draft"), ne(tenants.plan, "agency")))
    .orderBy(asc(outbox.createdAt))
    .limit(limit);
}
