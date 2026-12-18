/*
  Onboards a real client over Neon's HTTPS SQL endpoint.

  Same job as scripts/onboard.ts, and the same nine workflows, but for a
  machine that cannot open a Postgres connection on port 5432 — the build
  container among them. See migrate-neon.ts for the same reasoning.

  One difference matters and is called out here rather than hidden:
  Neon's HTTP driver has no interactive transactions, so these inserts run
  one after another. If a later one fails, the catch deletes the tenant
  and every row that hangs off it cascades away, leaving the database as
  it was. Prefer scripts/onboard.ts wherever 5432 is reachable.

  What it does NOT do, on purpose:
    - switch any workflow on, or any channel live;
    - enrol two-factor. The owner's authenticator app is enrolled by the
      owner, on their first sign-in. Nobody else ever holds their secret.

  Usage:
    DATABASE_URL=<neon url> npx tsx scripts/onboard-remote.ts \
      --business "Acme Plumbing" \
      --email owner@acme.co.uk \
      --name "Jo Bloggs" \
      [--phone "0121 496 0000"] \
      [--website https://acme.co.uk] \
      [--hours "Mon-Fri 8am-6pm"]
*/
import { randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq } from "drizzle-orm";
import * as schema from "../lib/db/schema";
import { automations, templates, tenants, users } from "../lib/db/schema";
import { hashPassword } from "../lib/auth/password";
import { AUTOMATIONS } from "../lib/automations/templates";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

/* Kept in step with lib/onboarding.ts, for the same reason. */
const RESERVED = new Set([
  "www", "app", "api", "admin", "agency",
  "demo", "staging", "preview", "mail", "clickworks",
]);

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");

  const business = arg("business")?.trim();
  const email = arg("email")?.trim().toLowerCase();
  const name = arg("name")?.trim();
  if (!business || !email || !name) {
    throw new Error('Usage: --business "Acme Plumbing" --email owner@acme.co.uk --name "Jo Bloggs"');
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error("That does not look like an email address.");
  }

  const db = drizzle(neon(url), { schema });

  const [taken] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (taken) throw new Error(`${email} already has an account. Nothing changed.`);

  const base =
    business.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) ||
    "client";
  let slug = base;
  for (let attempt = 0; attempt < 20; attempt++) {
    slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const [clash] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, slug))
      .limit(1);
    if (!clash) break;
    if (attempt === 19) throw new Error("Could not find a free address for that name.");
  }
  if (RESERVED.has(slug)) {
    throw new Error(`"${slug}" is a reserved address. Give the business a fuller name.`);
  }

  // Twelve random bytes, base64url: 96 bits, past brute-forcing.
  const password = randomBytes(12).toString("base64url");
  const passwordHash = await hashPassword(password);

  const [tenant] = await db
    .insert(tenants)
    .values({
      name: business,
      slug,
      // Live, not demo: this one's data is real and must never be badged
      // as a demonstration.
      plan: "live",
      timezone: "Europe/London",
      contactEmail: email,
      contactPhone: arg("phone")?.trim() || null,
      websiteUrl: arg("website")?.trim() || null,
      openingHours: arg("hours")?.trim() || null,
    })
    .returning();

  try {
    await db.insert(users).values({
      tenantId: tenant.id,
      email,
      name,
      passwordHash,
      role: "owner",
    });

    for (const spec of AUTOMATIONS) {
      await db.insert(automations).values({
        tenantId: tenant.id,
        key: spec.key,
        // Off to begin with, every one of them.
        enabled: false,
        channel: spec.channel,
        delayMinutes: spec.delayMinutes,
      });
      await db.insert(templates).values({
        tenantId: tenant.id,
        key: spec.key,
        subject: spec.subject ?? null,
        body: spec.body,
      });
    }
  } catch (error) {
    // No transaction to roll back, so undo it by hand. Users, automations
    // and templates all cascade from the tenant row.
    await db.delete(tenants).where(eq(tenants.id, tenant.id));
    throw error;
  }

  console.log(`Onboarded ${business}.`);
  console.log("");
  console.log(`  Address:   ${slug}`);
  console.log(`  Sign in:   ${email}`);
  console.log(`  Password:  ${password}`);
  console.log("");
  console.log("Shown once. It is stored only as a hash and cannot be read back.");
  console.log("All nine workflows are off and every channel is mocked.");
  process.exit(0);
}

main().catch((error) => {
  // Never print the connection string, password and all.
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
