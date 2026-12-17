"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireTenant } from "@/lib/auth/guards";
import { approveAndSend, discard } from "@/lib/outbox";

const uuid = z.uuid();

export type OutboxResult = { ok?: string; error?: string };

/** Approving is a person's decision, so it is recorded against their id. */
export async function approve(
  _previous: OutboxResult,
  formData: FormData,
): Promise<OutboxResult> {
  const { tenantId, userId } = await requireTenant();

  const id = uuid.safeParse(formData.get("messageId"));
  if (!id.success) return { error: "No such message." };

  const result = await approveAndSend(tenantId, userId, id.data);
  revalidatePath("/outbox");
  revalidatePath("/");

  if (!result.ok) return { error: result.reason };
  return {
    ok: result.mock
      ? "Approved. Recorded as sent — the channel is mocked, so nothing left the building."
      : "Approved and sent.",
  };
}

export async function reject(
  _previous: OutboxResult,
  formData: FormData,
): Promise<OutboxResult> {
  const { tenantId, userId } = await requireTenant();

  const id = uuid.safeParse(formData.get("messageId"));
  if (!id.success) return { error: "No such message." };

  await discard(tenantId, userId, id.data);
  revalidatePath("/outbox");
  revalidatePath("/");
  return { ok: "Discarded. It is kept in the log, not deleted." };
}
