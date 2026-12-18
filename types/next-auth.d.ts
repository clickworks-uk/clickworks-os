import type { DefaultSession } from "next-auth";

/** "agency" is a Clickworks person, who reads across tenants. */
export type OsRole = "owner" | "staff" | "agency";

declare module "next-auth" {
  interface User {
    tenantId: string;
    role: OsRole;
  }
  interface Session {
    user: { id: string; tenantId: string; role: OsRole } & DefaultSession["user"];
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    tenantId: string;
    role: OsRole;
  }
}
