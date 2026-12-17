/*
  A small in-process attempt counter.

  Honest about what it is: the count lives in one server instance's memory,
  so with several instances an attacker gets a few more tries than the
  number below and a restart clears it. It is there to make password
  guessing slow and noisy, not to be a wall. If the portal ever sees real
  traffic this wants moving to shared storage.
*/
type Bucket = { count: number; firstAt: number };

const buckets = new Map<string, Bucket>();
const WINDOW_MS = 15 * 60 * 1000;

/** Returns false when the key has used up its attempts for the window. */
export function takeAttempt(key: string, limit: number): boolean {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || now - existing.firstAt > WINDOW_MS) {
    buckets.set(key, { count: 1, firstAt: now });
    sweep(now);
    return true;
  }

  existing.count += 1;
  return existing.count <= limit;
}

export function clearAttempts(key: string): void {
  buckets.delete(key);
}

function sweep(now: number): void {
  if (buckets.size < 500) return;
  for (const [key, bucket] of buckets) {
    if (now - bucket.firstAt > WINDOW_MS) buckets.delete(key);
  }
}
