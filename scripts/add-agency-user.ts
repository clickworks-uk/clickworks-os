/*
  Creates a Clickworks person: someone who can read across every client.

  They belong to an "agency" tenant — Clickworks' own row — which exists
  so that one users table and one set of queries serve both kinds of
  person. Every list of clients filters that row out, because we are not
  one of our own clients.

  An agency account can read everything and write nothing to a client's
  data. That is enforced in lib/auth/guards.ts and by there being no
  insert, update or delete anywhere in lib/agency.ts.

  Usage:
    npx tsx scripts/add-agency-user.ts --email sam@getclickworks.com --name "Sam"
*/
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../lib/db";
import { tenants, users } from "../lib/db/schema";
import { hashPassword } from "../lib/auth/password";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function agencyTenant() {
  const [existing] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.plan, "agency"))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(tenants)
    .values({
      name: "Clickworks",
      slug: "clickworks",
      plan: "agency",
      timezone: "Europe/London",
    })
    .onConflictDoUpdate({ target: tenants.slug, set: { plan: "agency" } })
    .returning();
  return created;
}

async function main() {
  const email = arg("email")?.trim().toLowerCase();
  const name = arg("name")?.trim();

  if (!email || !name) {
    throw new Error('Usage: --email sam@getclickworks.com --name "Sam"');
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error("That does not look like an email address.");
  }

  const [taken] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (taken) throw new Error(`${email} already has an account. Nothing changed.`);

  const tenant = await agencyTenant();
  const password = randomBytes(12).toString("base64url");

  await db.insert(users).values({
    tenantId: tenant.id,
    email,
    name,
    passwordHash: await hashPassword(password),
    role: "agency",
  });

  console.log(`Added ${name} as a Clickworks agency user.`);
  console.log("");
  console.log(`  Sign in:   ${email}`);
  console.log(`  Password:  ${password}`);
  console.log("");
  console.log("  Send that over something other than email. Two-factor is set");
  console.log("  up on first sign-in. They land on /agency, not a client.");
  console.log("  They can read every client and write to none.");

  process.exit(0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
