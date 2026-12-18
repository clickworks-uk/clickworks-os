"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { users, recoveryCodes } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { findUserById } from "@/lib/auth/users";
import { takeAttempt } from "@/lib/auth/rate-limit";

export type AccountResult = { ok?: string; error?: string };

const change = z.object({
  current: z.string().min(1),
  next: z
    .string()
    .min(12, "Use at least twelve characters.")
    .max(200, "That is longer than anything needs to be."),
});

export async function changePassword(
  _previous: AccountResult,
  formData: FormData,
): Promise<AccountResult> {
  const session = await requireUser();

  const parsed = change.safeParse({
    current: formData.get("current"),
    next: formData.get("next"),
  });
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? "Fill in both password fields.",
    };
  }
  if (formData.get("next") !== formData.get("confirm")) {
    return { error: "The two new passwords do not match." };
  }

  if (!takeAttempt(`password:${session.user.id}`, 10)) {
    return { error: "Too many attempts. Try again in fifteen minutes." };
  }

  const user = await findUserById(session.user.id);
  if (!user) return { error: "Sign in again." };

  if (!(await verifyPassword(parsed.data.current, user.passwordHash))) {
    return { error: "That is not your current password." };
  }
  if (parsed.data.current === parsed.data.next) {
    return { error: "The new password is the same as the old one." };
  }

  await db
    .update(users)
    .set({ passwordHash: await hashPassword(parsed.data.next) })
    .where(eq(users.id, user.id));

  return { ok: "Password changed." };
}

/*
  Starting two-factor again, for a lost or replaced phone. It clears the
  secret rather than showing a new one here: the next sign-in walks through
  enrolment properly, including fresh recovery codes, and the current
  password is still required to get that far.
*/
export async function resetTwoFactor(
  _previous: AccountResult,
  formData: FormData,
): Promise<AccountResult> {
  const session = await requireUser();

  const current = String(formData.get("current") ?? "");
  if (!current) return { error: "Enter your password." };

  if (!takeAttempt(`2fa-reset:${session.user.id}`, 10)) {
    return { error: "Too many attempts. Try again in fifteen minutes." };
  }

  const user = await findUserById(session.user.id);
  if (!user) return { error: "Sign in again." };
  if (!(await verifyPassword(current, user.passwordHash))) {
    return { error: "That is not your password." };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ totpSecret: null, totpConfirmedAt: null })
      .where(eq(users.id, user.id));
    await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, user.id));
  });

  return {
    ok: "Two-factor reset. You will set it up again next time you sign in.",
  };
}
