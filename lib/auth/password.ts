import bcrypt from "bcryptjs";

/*
  bcrypt at cost 12. Higher is better until it is slow enough to be its own
  denial of service; 12 is roughly 250ms on this class of hardware, which is
  the usual balance for a login that is not called in a loop.
*/
const COST = 12;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}
