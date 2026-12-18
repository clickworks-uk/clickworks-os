import {
  pgTable,
  text,
  timestamp,
  uuid,
  integer,
  boolean,
  jsonb,
  pgEnum,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

/*
  ClickWorks OS — the data model.

  Three rules run through all of it.

  Every table that holds business data carries `tenantId`, and every query
  filters on it. The tenant is the hard boundary: one business can never see
  another's leads, and that is enforced in the query layer, not the UI.

  Nothing goes out without a person. An automation does not send — it writes
  a draft to `outbox` and records why. A human releases it. The approval is a
  column, not a button, so the rule survives a UI rewrite.

  Everything an automation or the assistant does leaves a row in
  `automationRuns`, including the runs that decided to do nothing. "It didn't
  fire" and "it fired and chose to skip" are different answers to an owner
  asking why their customer never got a text.

  Money is pence as an integer. Times are `timestamp with time zone`, read
  and written in Europe/London.
*/

/*
  "agency" is Clickworks itself, not a client.

  It is a row in the same table for the same reason the house row was on
  the marketing site: the alternative is a second table, a second set of
  queries and a second way for them to drift. Every list of businesses
  filters it out, because we are not one of our own clients.
*/
export const tenantPlanEnum = pgEnum("tenant_plan", ["demo", "live", "agency"]);

/*
  "agency" is a Clickworks person. They can read across every tenant and
  write to none of them — see lib/auth/guards.ts. A client's owner and
  staff can only ever see their own.
*/
export const userRoleEnum = pgEnum("user_role", ["owner", "staff", "agency"]);

/** Where a lead sits in the pipeline. Order here is the order on the board. */
export const stageEnum = pgEnum("stage", [
  "new",
  "contacted",
  "booked",
  "quoted",
  "won",
  "lost",
]);

export const channelEnum = pgEnum("channel", ["whatsapp", "sms", "email"]);

export const outboxStatusEnum = pgEnum("outbox_status", [
  /** Written by an automation or the assistant; nobody has looked yet. */
  "draft",
  /** A person released it. Ready for the sender. */
  "approved",
  "sent",
  "failed",
  /** A person decided against it. Kept, because the decision is the record. */
  "discarded",
]);

export const outboxAuthorEnum = pgEnum("outbox_author", [
  "automation",
  "assistant",
  "user",
]);

export const runStatusEnum = pgEnum("run_status", [
  "drafted",
  "skipped",
  "failed",
]);

export const bookingStatusEnum = pgEnum("booking_status", [
  "requested",
  "confirmed",
  "completed",
  "cancelled",
]);

export const invoiceStatusEnum = pgEnum("invoice_status", [
  "draft",
  "sent",
  "paid",
  "void",
]);

export const activityKindEnum = pgEnum("activity_kind", [
  "note",
  "stage_change",
  "message_out",
  "message_in",
  "booking",
  "invoice",
  "automation",
  "assistant",
]);

/**
 * The nine workflows. Stored as an enum rather than free text so a typo
 * cannot quietly create a tenth automation that nothing ever runs.
 */
export const automationKeyEnum = pgEnum("automation_key", [
  "instant_lead_followup",
  "missed_call_text_back",
  "booking_confirmation",
  "booking_reminder",
  "quote_followup",
  "invoice_chasing",
  "review_request",
  "cold_lead_reactivation",
  "weekly_owner_report",
]);

/* ------------------------------------------------------------------ */

/** A business the OS runs for. One row per client. */
export const tenants = pgTable(
  "tenants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    /*
      "demo" is a property of the data, not of the copy on the page. The UI
      reads this to badge every screen, so a demo tenant cannot be mistaken
      for a real one by anyone looking at a screenshot later.
    */
    plan: tenantPlanEnum("plan").notNull().default("live"),
    timezone: text("timezone").notNull().default("Europe/London"),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    websiteUrl: text("website_url"),
    openingHours: text("opening_hours"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("tenants_slug_idx").on(t.slug)],
);

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: userRoleEnum("role").notNull().default("owner"),
    totpSecret: text("totp_secret"),
    /** Set once a code has been accepted, so half-finished 2FA is visible. */
    totpConfirmedAt: timestamp("totp_confirmed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("users_email_idx").on(t.email),
    index("users_tenant_idx").on(t.tenantId),
  ],
);

/** One-time recovery codes, hashed like passwords. */
export const recoveryCodes = pgTable(
  "recovery_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (t) => [index("recovery_user_idx").on(t.userId)],
);

/** A lead or a customer. The same row — the stage is what differs. */
export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    /** Where they came from: "Website enquiry", "Missed call", "Referral". */
    source: text("source"),
    stage: stageEnum("stage").notNull().default("new"),
    /** What the job is worth, in pence. Null until it is quoted. */
    valuePence: integer("value_pence"),
    notes: text("notes"),
    /*
      Last time anything went out to them. The cold-lead sweep reads this,
      so it is maintained by the outbox rather than typed by hand.
    */
    lastContactedAt: timestamp("last_contacted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("contacts_tenant_idx").on(t.tenantId),
    index("contacts_stage_idx").on(t.tenantId, t.stage),
  ],
);

/** The timeline on a contact. Append-only: nothing here is edited. */
export const activities = pgTable(
  "activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    kind: activityKindEnum("kind").notNull(),
    body: text("body").notNull(),
    /** Whatever the kind needs: old and new stage, an amount, a run id. */
    meta: jsonb("meta"),
    /** Null when it was the system rather than a person. */
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("activities_contact_idx").on(t.contactId, t.createdAt)],
);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    subject: text("subject").notNull(),
    notes: text("notes"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: bookingStatusEnum("status").notNull().default("confirmed"),
    /** Set when the reminder has been drafted, so it is drafted once. */
    reminderRunAt: timestamp("reminder_run_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("bookings_tenant_idx").on(t.tenantId),
    index("bookings_start_idx").on(t.tenantId, t.startsAt),
  ],
);

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    reference: text("reference").notNull(),
    description: text("description").notNull(),
    amountPence: integer("amount_pence").notNull(),
    currency: text("currency").notNull().default("GBP"),
    status: invoiceStatusEnum("status").notNull().default("draft"),
    issuedOn: timestamp("issued_on", { withTimezone: true }),
    dueOn: timestamp("due_on", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** How many chasers have been drafted, so it does not nag forever. */
    chaseCount: integer("chase_count").notNull().default(0),
    lastChasedAt: timestamp("last_chased_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("invoices_reference_idx").on(t.tenantId, t.reference),
    index("invoices_tenant_idx").on(t.tenantId),
  ],
);

/** One row per workflow per tenant: on or off, and how it sends. */
export const automations = pgTable(
  "automations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    key: automationKeyEnum("key").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    channel: channelEnum("channel").notNull().default("whatsapp"),
    /** How long after the trigger it drafts. Zero means straight away. */
    delayMinutes: integer("delay_minutes").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("automations_tenant_key_idx").on(t.tenantId, t.key)],
);

/** The log. Every run, including the ones that decided to do nothing. */
export const automationRuns = pgTable(
  "automation_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    key: automationKeyEnum("key").notNull(),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    status: runStatusEnum("status").notNull(),
    /** What happened, in a sentence an owner can read. */
    detail: text("detail").notNull(),
    outboxId: uuid("outbox_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("runs_tenant_idx").on(t.tenantId, t.createdAt)],
);

/**
 * Everything outbound, drafted before it is sent.
 *
 * `mock` records whether the channel was real at the moment it went. A demo
 * and a live send therefore look different in the data, not only on screen.
 */
export const outbox = pgTable(
  "outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    channel: channelEnum("channel").notNull(),
    /** The number or address as it would be dialled or posted to. */
    toAddress: text("to_address").notNull(),
    subject: text("subject"),
    body: text("body").notNull(),
    status: outboxStatusEnum("status").notNull().default("draft"),
    author: outboxAuthorEnum("author").notNull(),
    automationKey: automationKeyEnum("automation_key"),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    mock: boolean("mock").notNull().default(true),
    failureReason: text("failure_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("outbox_tenant_idx").on(t.tenantId, t.createdAt),
    index("outbox_status_idx").on(t.tenantId, t.status),
  ],
);

/** Message templates, one per automation, editable per tenant. */
export const templates = pgTable(
  "templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    key: automationKeyEnum("key").notNull(),
    subject: text("subject"),
    /** Placeholders are {{name}}, {{business}}, {{amount}} and so on. */
    body: text("body").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("templates_tenant_key_idx").on(t.tenantId, t.key)],
);

/**
 * What the business wants the assistant to know: services, prices, hours,
 * FAQs. Plain text on purpose — one business's knowledge is small enough to
 * hand to the model whole, which is cheaper than a vector store and, more
 * usefully, auditable: you can read exactly what it was told.
 */
export const knowledge = pgTable(
  "knowledge",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("knowledge_tenant_idx").on(t.tenantId)],
);

/** The assistant's conversation, kept so the owner can scroll back. */
export const assistantMessages = pgTable(
  "assistant_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    role: text("role").notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("assistant_tenant_idx").on(t.tenantId, t.createdAt)],
);

/**
 * One row per sweep invocation, across every tenant.
 *
 * Without this, "did the scheduler run this morning?" is unanswerable: a
 * sweep that finds nothing to do writes no automation runs, so silence
 * looks identical to never having been called. This records the call
 * itself, which is the only way to tell a quiet morning from a broken
 * scheduler.
 */
export const sweepRuns = pgTable(
  "sweep_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** How it was triggered: the scheduler, or somebody with the secret. */
    source: text("source").notNull(),
    tenantsSwept: integer("tenants_swept").notNull().default(0),
    drafted: integer("drafted").notNull().default(0),
    skipped: integer("skipped").notNull().default(0),
    includedWeekly: boolean("included_weekly").notNull().default(false),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("sweep_runs_at_idx").on(t.createdAt)],
);

/* ------------------------------------------------------------------ */

export const tenantsRelations = relations(tenants, ({ many }) => ({
  users: many(users),
  contacts: many(contacts),
  bookings: many(bookings),
  invoices: many(invoices),
  automations: many(automations),
  outbox: many(outbox),
}));

export const contactsRelations = relations(contacts, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [contacts.tenantId],
    references: [tenants.id],
  }),
  activities: many(activities),
  bookings: many(bookings),
  invoices: many(invoices),
}));

export const activitiesRelations = relations(activities, ({ one }) => ({
  contact: one(contacts, {
    fields: [activities.contactId],
    references: [contacts.id],
  }),
  user: one(users, { fields: [activities.userId], references: [users.id] }),
}));
