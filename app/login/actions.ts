"use server";

import { eq } from "drizzle-orm";
import QRCode from "qrcode";
import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import { db } from "@/lib/db";
import { users, recoveryCodes } from "@/lib/db/schema";
import { verifyPassword } from "@/lib/auth/password";
import {
  issueChallenge,
  newRecoveryCodes,
  hashRecoveryCode,
  newTotpSecret,
  totpUri,
} from "@/lib/auth/totp";
import { findUserByEmail, normaliseEmail } from "@/lib/auth/users";
import { takeAttempt } from "@/lib/auth/rate-limit";
import type { LoginState } from "./state";


/*
  Step one: email and password.

  Whatever happens, the answer to a wrong email and the answer to a wrong
  password are the same sentence. Telling them apart would let anyone test
  which addresses have accounts here.
*/
async function startLogin(formData: FormData): Promise<LoginState> {
  const email = normaliseEmail(String(formData.get("email") ?? ""));
  const password = String(formData.get("password") ?? "");
  const wrong: LoginState = {
    step: "password",
    error: "That email and password do not match an account.",
  };

  if (!email || !password) return wrong;

  if (!takeAttempt(`login:${email}`, 10)) {
    return {
      step: "password",
      error: "Too many attempts. Try again in fifteen minutes.",
    };
  }

  const user = await findUserByEmail(email);
  if (!user) return wrong;

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return wrong;

  const challenge = issueChallenge(user.id);

  // Already set up: straight to the code.
  if (user.totpSecret && user.totpConfirmedAt) {
    return { step: "code", challenge };
  }

  /*
    Not set up yet, so set it up now. A fresh secret replaces any abandoned
    one and the old recovery codes go with it — codes that belong to a
    secret nobody ever confirmed are not worth keeping.
  */
  const secret = newTotpSecret();
  const plain = newRecoveryCodes();
  const hashes = await Promise.all(plain.map(hashRecoveryCode));

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ totpSecret: secret, totpConfirmedAt: null })
      .where(eq(users.id, user.id));
    await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, user.id));
    await tx
      .insert(recoveryCodes)
      .values(hashes.map((codeHash) => ({ userId: user.id, codeHash })));
  });

  const qr = await QRCode.toDataURL(totpUri(user.email, secret), {
    margin: 1,
    width: 240,
    color: { dark: "#1d1d1f", light: "#ffffff" },
  });

  return { step: "enrol", challenge, secret, qr, codes: plain };
}

/*
  Step two: the six-digit code. This is the only step that creates a
  session, and it goes through Auth.js so the cookie is signed the same way
  every other route reads it.
*/
async function finishLogin(
  previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const challenge = String(formData.get("challenge") ?? "");
  const code = String(formData.get("code") ?? "").trim();
  const back: LoginState =
    previous.step === "password" ? { step: "password" } : previous;

  if (!challenge || !code) {
    return { ...back, error: "Enter the code from your authenticator app." };
  }

  if (!takeAttempt(`code:${challenge}`, 8)) {
    return { ...back, error: "Too many attempts. Start again." };
  }

  try {
    await signIn("credentials", { challenge, code, redirectTo: "/" });
  } catch (error) {
    // A successful sign-in redirects by throwing, so let that through.
    if (error instanceof AuthError) {
      return {
        ...back,
        error:
          "That code was not accepted. Codes last thirty seconds — try the next one.",
      };
    }
    throw error;
  }

  return back;
}

export async function loginAction(
  previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const intent = String(formData.get("intent") ?? "password");
  if (intent === "code") return finishLogin(previous, formData);
  return startLogin(formData);
}
