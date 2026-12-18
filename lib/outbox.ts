import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { activities, contacts, outbox } from "@/lib/db/schema";
import { isLive, send } from "@/lib/channels";

/*
  The outbox: the only place a message leaves from.

  Three states that matter. A draft is written by an automation or the
  assistant and has been seen by nobody. Approved means a named person
  released it. Sent means a channel accepted it — or, in mock mode, that we
  recorded exactly what would have gone.

  Mock mode is not a stub. The message is fully formed: real copy, real
  recipient, real timing, real log. Only the final hop is simulated, so what
  a demo shows is what a live send would do. Switching a channel to live is
  one environment variable and one adapter, and nothing above this file
  changes.
*/

export type SendResult =
  | { ok: true; mock: boolean }
  | { ok: false; reason: string };

/**
 * Hands a message to its channel.
 *
 * A channel with no credentials is mocked: the row already holds
 * everything a real send would have used, so nothing above this line
 * behaves differently either way.
 */
async function deliver(message: typeof outbox.$inferSelect): Promise<SendResult> {
  if (!isLive(message.channel)) return { ok: true, mock: true };

  const result = await send(
    message.channel,
    message.toAddress,
    message.subject,
    message.body,
  );
  return result.ok ? { ok: true, mock: false } : { ok: false, reason: result.reason };
}

/**
 * Approve and send, in one step, as one person's decision.
 *
 * The tenant id is the caller's, from the session — a message id alone must
 * never be enough to send something from another business.
 */
export async function approveAndSend(
  tenantId: string,
  userId: string,
  messageId: string,
): Promise<SendResult> {
  const [message] = await db
    .select()
    .from(outbox)
    .where(and(eq(outbox.id, messageId), eq(outbox.tenantId, tenantId)))
    .limit(1);

  if (!message) return { ok: false, reason: "No such message." };
  if (message.status !== "draft") {
    return { ok: false, reason: "That message is not waiting for approval." };
  }

  const now = new Date();
  await db
    .update(outbox)
    .set({ status: "approved", approvedByUserId: userId, approvedAt: now })
    .where(eq(outbox.id, message.id));

  const result = await deliver(message);

  if (!result.ok) {
    await db
      .update(outbox)
      .set({ status: "failed", failureReason: result.reason })
      .where(eq(outbox.id, message.id));
    return result;
  }

  await db
    .update(outbox)
    .set({ status: "sent", sentAt: now, mock: result.mock })
    .where(eq(outbox.id, message.id));

  if (message.contactId) {
    // The cold-lead sweep reads this, so the outbox maintains it rather
    // than anyone having to remember to.
    await db
      .update(contacts)
      .set({ lastContactedAt: now })
      .where(eq(contacts.id, message.contactId));

    await db.insert(activities).values({
      tenantId,
      contactId: message.contactId,
      kind: "message_out",
      body: message.body,
      meta: {
        channel: message.channel,
        mock: result.mock,
        outboxId: message.id,
      },
      userId,
    });
  }

  return result;
}

/**
 * Decide against a draft.
 *
 * It is kept, not deleted: the decision not to send is part of the record,
 * and an owner asking "did we ever reply to her?" deserves the real answer.
 */
export async function discard(
  tenantId: string,
  userId: string,
  messageId: string,
): Promise<void> {
  await db
    .update(outbox)
    .set({ status: "discarded", approvedByUserId: userId, approvedAt: new Date() })
    .where(
      and(
        eq(outbox.id, messageId),
        eq(outbox.tenantId, tenantId),
        eq(outbox.status, "draft"),
      ),
    );
}
