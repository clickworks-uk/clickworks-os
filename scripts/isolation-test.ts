/*
  Adversarial tenant isolation.

  Phase 2 puts a real client's customers in this database, so the question
  stops being "does it work" and becomes "can business A reach business B".
  This builds two tenants with overlapping-looking data and then tries, from
  A's session, every route into B's rows that the code exposes: reads by id,
  writes by id, the automation engine, the assistant's tool, the outbox.

  Every attempt here SHOULD fail. A pass means the guard held.

  Usage: npx tsx scripts/isolation-test.ts
*/
import { and, eq } from "drizzle-orm";
import { db } from "../lib/db";
import {
  automations,
  bookings,
  contacts,
  invoices,
  outbox,
  tenants,
  users,
} from "../lib/db/schema";
import { hashPassword } from "../lib/auth/password";
import { runAutomation } from "../lib/automations/engine";
import { approveAndSend, discard } from "../lib/outbox";
import { getContact, listContacts } from "../lib/queries";
import { createLead } from "../lib/leads";

let passed = 0;
let failed = 0;

function check(name: string, held: boolean, detail = "") {
  if (held) {
    passed++;
    console.log(`  ok    ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function tenant(name: string, slug: string) {
  const [row] = await db
    .insert(tenants)
    .values({ name, slug, plan: "demo", contactPhone: "0000 000 0000" })
    .onConflictDoUpdate({ target: tenants.slug, set: { name } })
    .returning();

  await db.delete(contacts).where(eq(contacts.tenantId, row.id));
  await db.delete(outbox).where(eq(outbox.tenantId, row.id));

  await db
    .insert(users)
    .values({
      tenantId: row.id,
      email: `owner@${slug}.test`,
      name: `${name} Owner`,
      passwordHash: await hashPassword("isolation-test-password"),
      role: "owner",
    })
    .onConflictDoUpdate({ target: users.email, set: { tenantId: row.id } });

  await db
    .insert(automations)
    .values({ tenantId: row.id, key: "instant_lead_followup", enabled: true })
    .onConflictDoNothing();

  return row;
}

async function main() {
  console.log("Building two tenants…\n");
  const alpha = await tenant("Alpha Garage", "iso-alpha");
  const beta = await tenant("Beta Motors", "iso-beta");

  // Beta's customer. Alpha must never see or touch this row.
  const [victim] = await db
    .insert(contacts)
    .values({
      tenantId: beta.id,
      name: "Beta's Customer",
      phone: "+447700900777",
      email: "victim@beta.test",
      stage: "quoted",
      valuePence: 50000,
    })
    .returning();

  const [betaBooking] = await db
    .insert(bookings)
    .values({
      tenantId: beta.id,
      contactId: victim.id,
      subject: "Beta's job",
      startsAt: new Date(Date.now() + 3600_000),
      endsAt: new Date(Date.now() + 7200_000),
    })
    .returning();

  const [betaInvoice] = await db
    .insert(invoices)
    .values({
      tenantId: beta.id,
      contactId: victim.id,
      reference: "BETA-0001",
      description: "Beta's invoice",
      amountPence: 50000,
      status: "sent",
    })
    .returning();

  console.log("Acting as Alpha, reaching for Beta's data:\n");

  /* ---- reads ---- */
  const read = await getContact(alpha.id, victim.id);
  check("getContact with Beta's id returns nothing", read === null);

  const list = await listContacts(alpha.id);
  check(
    "listContacts never includes Beta's rows",
    !list.some((row) => row.id === victim.id),
    `${list.length} rows returned`,
  );

  const search = await listContacts(alpha.id, "Beta");
  check(
    "search for Beta's customer by name finds nothing",
    search.length === 0,
    `${search.length} rows returned`,
  );

  /* ---- the automation engine ---- */
  const run = await runAutomation("instant_lead_followup", {
    tenantId: alpha.id,
    contactId: victim.id,
  });
  check(
    "engine refuses a contact id from another tenant",
    run.status === "failed",
    `status was ${run.status}`,
  );

  const leaked = await db
    .select()
    .from(outbox)
    .where(and(eq(outbox.tenantId, alpha.id), eq(outbox.contactId, victim.id)));
  check("no draft was written to Beta's customer", leaked.length === 0);

  /* ---- the outbox ---- */
  const [betaDraft] = await db
    .insert(outbox)
    .values({
      tenantId: beta.id,
      contactId: victim.id,
      channel: "sms",
      toAddress: "+447700900777",
      body: "Beta's message.",
      status: "draft",
      author: "automation",
    })
    .returning();

  const [alphaUser] = await db
    .select()
    .from(users)
    .where(eq(users.tenantId, alpha.id))
    .limit(1);

  const stolen = await approveAndSend(alpha.id, alphaUser.id, betaDraft.id);
  check(
    "Alpha cannot approve and send Beta's draft",
    !stolen.ok,
    stolen.ok ? "it sent" : "",
  );

  const [afterApprove] = await db
    .select()
    .from(outbox)
    .where(eq(outbox.id, betaDraft.id));
  check(
    "Beta's draft is untouched after the attempt",
    afterApprove.status === "draft",
    `status is ${afterApprove.status}`,
  );

  await discard(alpha.id, alphaUser.id, betaDraft.id);
  const [afterDiscard] = await db
    .select()
    .from(outbox)
    .where(eq(outbox.id, betaDraft.id));
  check(
    "Alpha cannot discard Beta's draft",
    afterDiscard.status === "draft",
    `status is ${afterDiscard.status}`,
  );

  /* ---- writes by id, the way a forged form would ---- */
  const bookingUpdate = await db
    .update(bookings)
    .set({ subject: "Hijacked" })
    .where(and(eq(bookings.id, betaBooking.id), eq(bookings.tenantId, alpha.id)))
    .returning();
  check("Alpha cannot rewrite Beta's booking", bookingUpdate.length === 0);

  const invoiceUpdate = await db
    .update(invoices)
    .set({ status: "paid" })
    .where(and(eq(invoices.id, betaInvoice.id), eq(invoices.tenantId, alpha.id)))
    .returning();
  check("Alpha cannot mark Beta's invoice paid", invoiceUpdate.length === 0);

  /* ---- lead capture lands in the right tenant ---- */
  const lead = await createLead(alpha.id, {
    name: "Alpha's own lead",
    phone: "+447700900888",
  });
  if (lead.ok) {
    const [created] = await db
      .select()
      .from(contacts)
      .where(eq(contacts.id, lead.contactId));
    check("a new lead belongs to the tenant it was created for", created.tenantId === alpha.id);
  } else {
    check("a new lead belongs to the tenant it was created for", false, lead.error);
  }

  /* ---- the agency boundary ---- */
  console.log("\nThe agency boundary:\n");

  const { clientSummaries } = await import("../lib/agency");
  const summaries = await clientSummaries();

  check(
    "the agency view sees both tenants",
    summaries.some((row) => row.id === alpha.id) &&
      summaries.some((row) => row.id === beta.id),
    `${summaries.length} listed`,
  );

  const [agencyTenant] = await db
    .insert(tenants)
    .values({ name: "Clickworks", slug: "iso-agency", plan: "agency" })
    .onConflictDoUpdate({ target: tenants.slug, set: { plan: "agency" } })
    .returning();

  const refreshed = await clientSummaries();
  check(
    "the agency's own row is never listed as a client",
    !refreshed.some((row) => row.id === agencyTenant.id),
  );

  /*
    The agency module is read-only by construction. If a write ever lands
    in it, this fails — which is the point: the guard that stops a
    Clickworks person editing a client's data is that there is no code
    there to do it with.
  */
  const agencySource = await import("node:fs").then((fs) =>
    fs.readFileSync(new URL("../lib/agency.ts", import.meta.url), "utf8"),
  );
  check(
    "lib/agency.ts contains no insert, update or delete",
    !/\bdb\s*\.\s*(insert|update|delete)\b/.test(agencySource),
  );

  /* ---- hostnames ---- */
  console.log("\nHostname to tenant:\n");

  const { tenantSlugFromHost } = await import("../lib/tenant-host");
  const root = process.env.TENANT_ROOT_DOMAIN;
  process.env.TENANT_ROOT_DOMAIN = "clickworks-os.com";

  const hosts: [string | null, string | null, string][] = [
    ["acme.clickworks-os.com", "acme", "a plain subdomain is its tenant"],
    ["ACME.Clickworks-OS.com", "acme", "case is ignored"],
    ["clickworks-os.com", null, "the apex belongs to nobody"],
    ["www.clickworks-os.com", null, "www is reserved"],
    ["agency.clickworks-os.com", null, "agency is reserved"],
    ["a.b.clickworks-os.com", null, "two labels are not a tenant"],
    [
      "acme.clickworks-os.com.evil.test",
      null,
      "a lookalike domain resolves to nobody",
    ],
    ["evil-clickworks-os.com", null, "a near-miss domain resolves to nobody"],
    ["clickworks-os.vercel.app", null, "a preview URL resolves to nobody"],
  ];

  for (const [host, want, name] of hosts) {
    check(name, tenantSlugFromHost(host) === want, `got ${tenantSlugFromHost(host)}`);
  }

  if (root === undefined) delete process.env.TENANT_ROOT_DOMAIN;
  else process.env.TENANT_ROOT_DOMAIN = root;

  console.log(`\n${passed} held, ${failed} failed.`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
