import { generateSecret, generateURI, verify } from "otplib";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";

/*
  Time-based one-time codes, the second factor.

  Thirty seconds of tolerance either side of now: a code stays valid for the
  30 seconds it is shown plus the 30 before, which covers a phone whose clock
  has drifted slightly without widening the window enough to matter.
*/
const EPOCH_TOLERANCE_SECONDS = 30;

export function newTotpSecret(): string {
  return generateSecret();
}

/** The otpauth:// URI a phone's authenticator app scans. */
export function totpUri(email: string, secret: string): string {
  return generateURI({ issuer: "Clickworks", label: email, secret });
}

export async function verifyTotp(code: string, secret: string): Promise<boolean> {
  try {
    const result = await verify({
      secret,
      token: code.replace(/\s/g, ""),
      epochTolerance: EPOCH_TOLERANCE_SECONDS,
    });
    return result.valid;
  } catch {
    // A malformed secret throws rather than returning an invalid result.
    return false;
  }
}

/** Ten single-use codes, for when the phone is lost. */
export function newRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () =>
    randomBytes(5).toString("hex").toUpperCase().match(/.{1,5}/g)!.join("-"),
  );
}

export function hashRecoveryCode(code: string): Promise<string> {
  return bcrypt.hash(normaliseRecoveryCode(code), 10);
}

export function verifyRecoveryCode(code: string, hash: string): Promise<boolean> {
  return bcrypt.compare(normaliseRecoveryCode(code), hash);
}

function normaliseRecoveryCode(code: string): string {
  return code.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

/*
  The login challenge.

  Proving the password is step one; the code is step two. Between them the
  server holds nothing, so the browser carries a short-lived signed token
  saying only "this user's password checked out at this time". It is not a
  session: it grants nothing on its own, it expires in five minutes, and
  the signature means the browser cannot change whose it is.
*/
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

function challengeKey(): Buffer {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  return createHash("sha256").update(`${secret}:login-challenge`).digest();
}

function sign(body: string): string {
  return createHash("sha256")
    .update(Buffer.concat([challengeKey(), Buffer.from(body)]))
    .digest("base64url");
}

export function issueChallenge(userId: string): string {
  const body = `${userId}.${Date.now() + CHALLENGE_TTL_MS}`;
  return `${Buffer.from(body).toString("base64url")}.${sign(body)}`;
}

/** The user id the challenge is for, or null if it is bad or expired. */
export function readChallenge(token: string): string | null {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;

  const body = Buffer.from(encoded, "base64url").toString("utf8");
  const expected = sign(body);

  // Constant time, so the comparison cannot be used to guess a signature.
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  const [userId, expiresAt] = body.split(".");
  if (!userId || !expiresAt) return null;
  if (Number(expiresAt) < Date.now()) return null;

  return userId;
}
