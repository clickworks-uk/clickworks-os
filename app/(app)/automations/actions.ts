"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { automations } from "@/lib/db/schema";
import { requireTenant } from "@/lib/auth/guards";

const keys = z.enum([
  "instant_lead_followup",
  "missed_call_text_back",
  "booking_confirmation",
  "booking_reminder",
  "quote_followup",
  "invoice_chasing",
  "review_request",
  "cold_lead_reactivation",
  "weekly_owner_report",
]);
const channels = z.enum(["whatsapp", "sms", "email"]);

/**
 * Turns one workflow on or off.
 *
 * Upserts rather than updates: a tenant seeded before a new workflow
 * existed has no row for it, and the absence means off. Writing the row on
 * first toggle is what turns it on.
 */
export async function toggleAutomation(formData: FormData): Promise<void> {
  const { tenantId } = await requireTenant();

  const key = keys.safeParse(formData.get("key"));
  if (!key.success) return;
  const enabled = String(formData.get("enabled") ?? "") === "on";

  await db
    .insert(automations)
    .values({ tenantId, key: key.data, enabled })
    .onConflictDoUpdate({
      target: [automations.tenantId, automations.key],
      set: { enabled, updatedAt: new Date() },
    });

  revalidatePath("/automations");
  revalidatePath("/");
}

export async function setChannel(formData: FormData): Promise<void> {
  const { tenantId } = await requireTenant();

  const key = keys.safeParse(formData.get("key"));
  const channel = channels.safeParse(formData.get("channel"));
  if (!key.success || !channel.success) return;

  await db
    .update(automations)
    .set({ channel: channel.data, updatedAt: new Date() })
    .where(
      and(eq(automations.tenantId, tenantId), eq(automations.key, key.data)),
    );

  revalidatePath("/automations");
}
