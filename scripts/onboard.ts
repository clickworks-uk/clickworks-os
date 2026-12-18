/*
  Onboards a real client: a business, its owner, and the nine workflows.

  There is no sign-up page and there should not be one. An account on this
  system can read a business's entire customer list, so accounts are made
  deliberately, by us, one at a time.

  What it does NOT do, on purpose: switch any channel live. A new tenant
  starts with everything mocked, so the first week is the owner watching
  the Outbox fill with drafts that are exactly right before anything can
  reach a customer. Going live is a separate, deliberate step.

  Usage:
    npx tsx scripts/onboard.ts \
      --business "Acme Plumbing" \
      --email owner@acme.co.uk \
      --name "Jo Bloggs" \
      [--phone "0121 496 0000"] \
      [--website https://acme.co.uk] \
      [--hours "Mon-Fri 8am-6pm"]
*/
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../lib/db";
import { automations, templates, tenants, users } from "../lib/db/schema";
import { hashPassword } from "../lib/auth/password";
import { AUTOMATIONS } from "../lib/automations/templates";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

/** A URL-safe slug, with a suffix if that one is taken. */
async function uniqueSlug(business: string): Promise<string> {
  const base =
    business
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "client";

  for (let attempt = 0; attempt < 20; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const [taken] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, slug))
      .limit(1);
    if (!taken) return slug;
  }
  throw new Error("Could not find a free slug for that name.");
}

async function main() {
  const business = arg("business")?.trim();
  const email = arg("email")?.trim().toLowerCase();
  const name = arg("name")?.trim();

  if (!business || !email || !name) {
    throw new Error(
      'Usage: --business "Acme Plumbing" --email owner@acme.co.uk --name "Jo Bloggs"',
    );
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error("That does not look like an email address.");
  }

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing) {
    throw new Error(`${email} already has an account. Nothing was changed.`);
  }

  const slug = await uniqueSlug(business);

  const [tenant] = await db
    .insert(tenants)
    .values({
      name: business,
      slug,
      // Live, not demo: this one's data is real and must never be badged
      // as a demonstration.
      plan: "live",
      timezone: "Europe/London",
      contactPhone: arg("phone")?.trim() || null,
      contactEmail: email,
      websiteUrl: arg("website")?.trim() || null,
      openingHours: arg("hours")?.trim() || null,
    })
    .returning();

  // Twelve random bytes, base64url: 96 bits, past brute-forcing.
  const password = randomBytes(12).toString("base64url");

  await db.insert(users).values({
    tenantId: tenant.id,
    email,
    name,
    passwordHash: await hashPassword(password),
    role: "owner",
  });

  for (const spec of AUTOMATIONS) {
    await db
      .insert(automations)
      .values({
        tenantId: tenant.id,
        // Off to begin with. A new client's first week is spent reading
        // drafts, not having them appear while nobody is looking.
        enabled: false,
        key: spec.key,
        channel: spec.channel,
        delayMinutes: spec.delayMinutes,
      })
      .onConflictDoNothing();

    await db
      .insert(templates)
      .values({
        tenantId: tenant.id,
        key: spec.key,
        subject: spec.subject ?? null,
        body: spec.body,
      })
      .onConflictDoNothing();
  }

  console.log(`Onboarded ${business}.`);
  console.log("");
  console.log(`  Slug:          ${slug}`);
  console.log(`  Enquiry form:  /enquiry?for=${slug}`);
  console.log(`  Webhook body:  { "tenant": "${slug}", "name": "…", "phone": "…" }`);
  console.log("");
  console.log(`  Sign in:       ${email}`);
  console.log(`  Password:      ${password}`);
  console.log("");
  console.log("  Send that password over something other than email. They set");
  console.log("  up two-factor on first sign-in and change it in Settings.");
  console.log("");
  console.log("  All nine automations are OFF and every channel is mocked.");
  console.log("  Switch them on one at a time once the wording is right.");

  process.exit(0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
