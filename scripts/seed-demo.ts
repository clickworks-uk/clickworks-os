/*
  Seeds the demo tenant: a fictional independent garage in Birmingham.

  Everything in here is invented, and the tenant is marked `plan: "demo"` so
  the app badges it on screen. That flag is in the data rather than only in
  the copy, so a screenshot of this taken out of context still says "demo".

  Safe to run more than once: it clears the demo tenant's rows and rebuilds
  them, and it refuses to touch a live tenant.

  Usage:  npm run db:seed
*/
import { eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { db as localDb } from "../lib/db";
import type * as schema from "../lib/db/schema";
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
} from "../lib/db/schema";
import { hashPassword } from "../lib/auth/password";
import { AUTOMATIONS } from "../lib/automations/templates";

const SLUG = "demo-garage";
const DEMO_PASSWORD = "clickworks-demo";

/** Hours ago, as a Date. Keeps the seed readable. */
const ago = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000);
const ahead = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000);

/**
 * Seeds the demo tenant into whichever client it is handed.
 *
 * Typed as the postgres.js client because that is what the app uses and
 * what gives the seed body its inference. The Neon HTTP client has the
 * same surface for everything here but different type parameters, so the
 * one cast lives at that call site, in seed-remote.ts, rather than
 * loosening every row in this file.
 */
export async function seedDemo(db: PostgresJsDatabase<typeof schema>) {
  const [tenant] = await db
    .insert(tenants)
    .values({
      name: "Halewood Motors",
      slug: SLUG,
      plan: "demo",
      timezone: "Europe/London",
      contactEmail: "hello@halewoodmotors.example",
      contactPhone: "0121 496 0000",
      websiteUrl: "https://halewoodmotors.example",
      openingHours: "Mon–Fri 8am–6pm, Sat 8am–1pm, closed Sunday",
    })
    .onConflictDoUpdate({ target: tenants.slug, set: { plan: "demo" } })
    .returning();

  if (tenant.plan !== "demo") {
    throw new Error("Refusing to seed demo data into a live tenant.");
  }

  // Rebuild from clean. Children go first; most cascade, but being explicit
  // means this does not depend on the order the foreign keys were declared.
  await db.delete(outbox).where(eq(outbox.tenantId, tenant.id));
  await db.delete(automationRuns).where(eq(automationRuns.tenantId, tenant.id));
  await db.delete(activities).where(eq(activities.tenantId, tenant.id));
  await db.delete(invoices).where(eq(invoices.tenantId, tenant.id));
  await db.delete(bookings).where(eq(bookings.tenantId, tenant.id));
  await db.delete(contacts).where(eq(contacts.tenantId, tenant.id));
  await db.delete(knowledge).where(eq(knowledge.tenantId, tenant.id));

  /* ---- the owner's login ---- */
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  await db
    .insert(users)
    .values({
      tenantId: tenant.id,
      email: "owner@halewoodmotors.example",
      name: "Dev Halewood",
      passwordHash,
      role: "owner",
    })
    .onConflictDoUpdate({
      target: users.email,
      set: { passwordHash, tenantId: tenant.id },
    });

  /* ---- the nine workflows, with their default wording ---- */
  for (const spec of AUTOMATIONS) {
    await db
      .insert(automations)
      .values({
        tenantId: tenant.id,
        key: spec.key,
        enabled: true,
        channel: spec.channel,
        delayMinutes: spec.delayMinutes,
      })
      .onConflictDoUpdate({
        target: [automations.tenantId, automations.key],
        set: { enabled: true, channel: spec.channel },
      });

    await db
      .insert(templates)
      .values({
        tenantId: tenant.id,
        key: spec.key,
        subject: spec.subject ?? null,
        body: spec.body,
      })
      .onConflictDoUpdate({
        target: [templates.tenantId, templates.key],
        set: { body: spec.body, subject: spec.subject ?? null },
      });
  }

  /* ---- what the assistant is allowed to know ---- */
  await db.insert(knowledge).values([
    {
      tenantId: tenant.id,
      title: "Services and prices",
      body: [
        "MOT test — £54.85 (the legal maximum for a class 4 car).",
        "Interim service — £119. Full service — £189.",
        "Brake pads, front or rear — from £140 fitted.",
        "Clutch replacement — quoted per vehicle after inspection.",
        "Diagnostics — £45, waived if the repair is done with us.",
        "Courtesy car available on jobs over a day, booked in advance.",
      ].join("\n"),
    },
    {
      tenantId: tenant.id,
      title: "Opening hours and location",
      body: [
        "Monday to Friday, 8am to 6pm. Saturday 8am to 1pm. Closed Sunday.",
        "Last MOT slot is 5pm on weekdays and noon on Saturday.",
        "We are on the Coventry Road, with parking behind the workshop.",
      ].join("\n"),
    },
    {
      tenantId: tenant.id,
      title: "Common questions",
      body: [
        "Do you take cards? Yes, all major cards, and bank transfer.",
        "Can I wait with the car? Yes for an MOT or a service; there is a waiting room.",
        "Do you do collection? Within five miles, on jobs over £200.",
        "How long is an MOT? About 45 minutes.",
        "Do you work on vans? Up to class 7.",
      ].join("\n"),
    },
  ]);

  /* ---- the people ---- */
  const people = await db
    .insert(contacts)
    .values([
      {
        tenantId: tenant.id,
        name: "Priya Raghunathan",
        email: "priya.r@example.com",
        phone: "+447700900110",
        source: "Website enquiry",
        stage: "new",
        notes: "Clutch slipping on a 2017 Golf. Asked for a call back.",
        createdAt: ago(2),
      },
      {
        tenantId: tenant.id,
        name: "Tom Beresford",
        email: "tom.beresford@example.com",
        phone: "+447700900111",
        source: "Missed call",
        stage: "contacted",
        lastContactedAt: ago(26),
        notes: "Rang about an MOT, did not get through.",
        createdAt: ago(28),
      },
      {
        tenantId: tenant.id,
        name: "Aisha Bello",
        email: "aisha.bello@example.com",
        phone: "+447700900112",
        source: "Website enquiry",
        stage: "booked",
        lastContactedAt: ago(20),
        valuePence: 18900,
        notes: "Full service booked for tomorrow morning.",
        createdAt: ago(72),
      },
      {
        tenantId: tenant.id,
        name: "Gareth Pryce",
        email: "gareth.pryce@example.com",
        phone: "+447700900113",
        source: "Referral",
        stage: "quoted",
        lastContactedAt: ago(52),
        valuePence: 84000,
        notes: "Quoted for a clutch on an Astra. Thinking about it.",
        createdAt: ago(120),
      },
      {
        tenantId: tenant.id,
        name: "Marek Nowicki",
        email: "marek.nowicki@example.com",
        phone: "+447700900114",
        source: "Website enquiry",
        stage: "won",
        lastContactedAt: ago(8),
        valuePence: 24500,
        notes: "Brakes done Tuesday. Invoice sent.",
        createdAt: ago(240),
      },
      {
        tenantId: tenant.id,
        name: "Hayley Dunn",
        email: "hayley.dunn@example.com",
        phone: "+447700900115",
        source: "Website enquiry",
        stage: "contacted",
        lastContactedAt: ago(24 * 19),
        notes: "Asked about a cambelt in November. Never came back.",
        createdAt: ago(24 * 21),
      },
    ])
    .returning();

  const byName = new Map(people.map((p) => [p.name, p]));
  const aisha = byName.get("Aisha Bello")!;
  const marek = byName.get("Marek Nowicki")!;
  const gareth = byName.get("Gareth Pryce")!;

  /* ---- the diary ---- */
  await db.insert(bookings).values([
    {
      tenantId: tenant.id,
      contactId: aisha.id,
      subject: "Full service — Fiesta",
      startsAt: ahead(20),
      endsAt: ahead(22),
      status: "confirmed",
    },
    {
      tenantId: tenant.id,
      contactId: marek.id,
      subject: "Front brake pads — Passat",
      startsAt: ago(30),
      endsAt: ago(28),
      status: "completed",
    },
    {
      tenantId: tenant.id,
      contactId: gareth.id,
      subject: "Clutch inspection — Astra",
      startsAt: ahead(96),
      endsAt: ahead(98),
      status: "requested",
    },
  ]);

  /* ---- the money ---- */
  await db.insert(invoices).values([
    {
      tenantId: tenant.id,
      contactId: marek.id,
      reference: "HM-1043",
      description: "Front brake pads and discs, Passat",
      amountPence: 24500,
      status: "sent",
      issuedOn: ago(24 * 9),
      dueOn: ago(24 * 2),
    },
    {
      tenantId: tenant.id,
      contactId: aisha.id,
      reference: "HM-1044",
      description: "Full service, Fiesta",
      amountPence: 18900,
      status: "draft",
    },
    {
      tenantId: tenant.id,
      contactId: gareth.id,
      reference: "HM-1041",
      description: "Diagnostics, Astra",
      amountPence: 4500,
      status: "paid",
      issuedOn: ago(24 * 20),
      dueOn: ago(24 * 6),
      paidAt: ago(24 * 7),
    },
  ]);

  /* ---- a little history, so a timeline is not empty on day one ---- */
  await db.insert(activities).values([
    {
      tenantId: tenant.id,
      contactId: marek.id,
      kind: "stage_change",
      body: "Moved from Quoted to Won.",
      meta: { from: "quoted", to: "won" },
      createdAt: ago(31),
    },
    {
      tenantId: tenant.id,
      contactId: marek.id,
      kind: "booking",
      body: "Booked in for front brake pads.",
      createdAt: ago(50),
    },
    {
      tenantId: tenant.id,
      contactId: gareth.id,
      kind: "note",
      body: "Quoted £840 for the clutch, including the release bearing.",
      createdAt: ago(52),
    },
  ]);

  console.log("Seeded the demo tenant: Halewood Motors (fictional).");
  console.log(`  Sign in: owner@halewoodmotors.example / ${DEMO_PASSWORD}`);
  console.log("  Two-factor is set up on first sign-in.");
  console.log(`  ${people.length} contacts, 3 bookings, 3 invoices, 3 knowledge notes.`);
  console.log("  Nothing has been drafted yet — run the demo scenario for that.");
}

// Running this file directly seeds the database in DATABASE_URL over TCP.
if (process.argv[1]?.endsWith("seed-demo.ts")) {
  seedDemo(localDb)
    .then(() => process.exit(0))
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    });
}
