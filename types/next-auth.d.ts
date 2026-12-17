import type { DefaultSession } from "next-auth";

export type OsRole = "owner" | "staff";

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
