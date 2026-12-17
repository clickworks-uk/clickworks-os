import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/*
  Encryption at rest for the few secrets the database holds — currently
  Google refresh tokens.

  AES-256-GCM, so the ciphertext is authenticated: a tampered value fails to
  decrypt rather than decrypting to something else. The IV is random per
  value and stored alongside, which is what stops two identical tokens
  producing identical ciphertext.
*/

function key(): Buffer {
  const secret = process.env.PORTAL_ENCRYPTION_KEY;
  if (!secret || secret.length < 32) {
    throw new Error(
      "PORTAL_ENCRYPTION_KEY is missing or too short (32+ characters).",
    );
  }
  // Hashed to exactly 32 bytes, so any sufficiently long passphrase works
  // and the caller does not have to produce raw key material by hand.
  return createHash("sha256").update(secret).digest();
}

/** Returns "iv.tag.ciphertext", all base64url. */
export function encrypt(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    enc.toString("base64url"),
  ].join(".");
}

export function decrypt(payload: string): string {
  const [iv, tag, data] = payload.split(".");
  if (!iv || !tag || !data) throw new Error("Malformed encrypted value.");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(data, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
