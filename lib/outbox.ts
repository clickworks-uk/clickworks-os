import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { activities, contacts, outbox } from "@/lib/db/schema";
import { channelIsLive } from "@/lib/automations/engine";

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
 * Every adapter is unbuilt except email, and even that one is off until a
 * key is set. Until then this records the send without making it, which is
 * what `mock` on the row means.
 */
async function deliver(message: typeof outbox.$inferSelect): Promise<SendResult> {
  if (!channelIsLive(message.channel)) {
    // Mocked. The row already holds everything a real send would have used.
    return { ok: true, mock: true };
  }

  if (message.channel === "email") {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.MAIL_FROM;
    if (!key || !from) return { ok: false, reason: "Email is not configured." };

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [message.toAddress],
        subject: message.subject ?? "A message",
        text: message.body,
      }),
    });

    if (!response.ok) {
      // The provider's own words go to the server log, never to the screen
      // and never into the database with the customer's data.
      console.error("Resend refused a send", response.status);
      return { ok: false, reason: "The email provider refused it." };
    }
    return { ok: true, mock: false };
  }

  /*
    WhatsApp and SMS are Phase 2. They are reachable here the moment an
    adapter exists, and until then saying so plainly beats pretending.
  */
  return {
    ok: false,
    reason: `${message.channel} is not connected yet.`,
  };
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
