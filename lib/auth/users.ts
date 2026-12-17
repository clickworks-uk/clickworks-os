import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { users, recoveryCodes } from "@/lib/db/schema";
import { verifyRecoveryCode } from "@/lib/auth/totp";

export type OsUser = typeof users.$inferSelect;

/** Email is matched case-insensitively; it is stored lower-cased. */
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function findUserByEmail(email: string): Promise<OsUser | null> {
  const [row] = await db
    .select()
    .from(users)
    .where(eq(users.email, normaliseEmail(email)))
    .limit(1);
  return row ?? null;
}

export async function findUserById(id: string): Promise<OsUser | null> {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return row ?? null;
}

/**
 * Spend a recovery code. True only if an unused code matched, and it is
 * marked used in the same breath so it cannot be replayed.
 */
export async function spendRecoveryCode(
  userId: string,
  code: string,
): Promise<boolean> {
  const rows = await db
    .select()
    .from(recoveryCodes)
    .where(and(eq(recoveryCodes.userId, userId), isNull(recoveryCodes.usedAt)));

  for (const row of rows) {
    if (await verifyRecoveryCode(code, row.codeHash)) {
      const updated = await db
        .update(recoveryCodes)
        .set({ usedAt: new Date() })
        .where(and(eq(recoveryCodes.id, row.id), isNull(recoveryCodes.usedAt)))
        .returning({ id: recoveryCodes.id });
      // Empty when a parallel request already spent it, so it does not count.
      return updated.length > 0;
    }
  }
  return false;
}
