/*
  Creates a Clickworks person over Neon's HTTPS SQL endpoint.

  Same job as scripts/add-agency-user.ts — see that file for what an
  agency account is and why it can read everything and write nothing —
  but for a machine that cannot open a Postgres connection on port 5432.
  See migrate-neon.ts for the same reasoning.

  Two inserts, no transaction to lose: if the second fails, the first is
  the agency tenant row, which is created at most once and is harmless on
  its own.

  It does NOT enrol two-factor. The account's authenticator app is
  enrolled by the person themselves, on their first sign-in, and nobody
  else ever holds their secret.

  Usage:
    DATABASE_URL=<neon url> npx tsx scripts/add-agency-user-remote.ts \
      --email sam@getclickworks.com --name "Sam"
*/
import { randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq } from "drizzle-orm";
import * as schema from "../lib/db/schema";
import { tenants, users } from "../lib/db/schema";
import { hashPassword } from "../lib/auth/password";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");

  const email = arg("email")?.trim().toLowerCase();
  const name = arg("name")?.trim();
  if (!email || !name) {
    throw new Error('Usage: --email sam@getclickworks.com --name "Sam"');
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

  const [existing] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.plan, "agency"))
    .limit(1);

  const tenant =
    existing ??
    (
      await db
        .insert(tenants)
        .values({
          name: "Clickworks",
          slug: "clickworks",
          plan: "agency",
          timezone: "Europe/London",
        })
        .onConflictDoUpdate({ target: tenants.slug, set: { plan: "agency" } })
        .returning()
    )[0];

  // Twelve random bytes, base64url: 96 bits, past brute-forcing.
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
  console.log("Shown once. It is stored only as a hash and cannot be read back.");
  process.exit(0);
}

main().catch((error) => {
  // Never print the connection string, password and all.
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
