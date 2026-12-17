import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/*
  One Postgres client for the whole app.

  `prepare: false` because the production connection string points at a
  pooler in transaction mode: a connection moves to the next request the
  moment a statement finishes, so a prepared statement made on one request
  is gone before the next can use it.

  Cached on globalThis because Next.js reloads modules on every request in
  development, and a fresh pool per reload exhausts the server's connection
  limit within a minute.
*/
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL is not set. See the README for the database setup.",
  );
}

const globalForDb = globalThis as unknown as {
  osSql?: ReturnType<typeof postgres>;
};

const sql =
  globalForDb.osSql ??
  postgres(connectionString, { max: 5, idle_timeout: 20, prepare: false });

if (process.env.NODE_ENV !== "production") globalForDb.osSql = sql;

export const db = drizzle(sql, { schema });
export { schema };
