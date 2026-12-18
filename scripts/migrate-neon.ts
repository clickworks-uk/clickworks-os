/*
  Applies the drizzle migrations over Neon's HTTPS SQL endpoint.

  Why not `drizzle-kit migrate`? That opens a normal Postgres connection on
  port 5432, which some networks (this build container among them) do not
  allow out. Neon also speaks SQL over HTTPS, so this does the same work
  through the one port everything allows.

  On a machine that can reach Postgres directly, `npx drizzle-kit migrate`
  is the simpler command and does exactly the same thing.

  Usage: DATABASE_URL=<neon url> npx tsx scripts/migrate-neon.ts
*/
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");

  const db = drizzle(neon(url));
  await migrate(db, { migrationsFolder: "./drizzle" });

  console.log("Migrations applied.");
  process.exit(0);
}

main().catch((error) => {
  // Never print the connection string itself, password and all.
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
