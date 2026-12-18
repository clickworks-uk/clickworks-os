/*
  Seeds the demo tenant over Neon's HTTPS endpoint.

  Same seed body as `npm run db:seed` — it imports it — but with a client
  that speaks HTTP rather than opening a Postgres connection on 5432, for
  machines whose network does not allow that.

  Usage: DATABASE_URL=<neon url> npx tsx scripts/seed-remote.ts
*/
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "../lib/db/schema";
import { seedDemo } from "./seed-demo";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");

  /*
    The cast is the whole point of this file: the HTTP client does the same
    inserts and deletes as the TCP one, but drizzle types them separately.
  */
  const db = drizzle(neon(url), { schema });
  await seedDemo(db as unknown as Parameters<typeof seedDemo>[0]);
  process.exit(0);
}

main().catch((error) => {
  // Never print the connection string, password and all.
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
