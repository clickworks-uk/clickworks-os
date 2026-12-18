"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { templates, tenants } from "@/lib/db/schema";
import { requireOwner, requireTenant } from "@/lib/auth/guards";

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

/** The business profile. Owner only — it is what every message signs off as. */
export async function saveProfile(formData: FormData): Promise<void> {
  const { tenantId } = await requireOwner();

  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;

  await db
    .update(tenants)
    .set({
      name,
      contactPhone: String(formData.get("contactPhone") ?? "").trim() || null,
      contactEmail: String(formData.get("contactEmail") ?? "").trim() || null,
      websiteUrl: String(formData.get("websiteUrl") ?? "").trim() || null,
      openingHours: String(formData.get("openingHours") ?? "").trim() || null,
    })
    .where(eq(tenants.id, tenantId));

  revalidatePath("/settings");
  revalidatePath("/");
}

/** The wording a workflow uses. Upserts, so a missing row is not an error. */
export async function saveTemplate(formData: FormData): Promise<void> {
  const { tenantId } = await requireTenant();

  const key = keys.safeParse(formData.get("key"));
  const body = String(formData.get("body") ?? "").trim();
  if (!key.success || !body) return;

  const subject = String(formData.get("subject") ?? "").trim() || null;

  await db
    .insert(templates)
    .values({ tenantId, key: key.data, body, subject })
    .onConflictDoUpdate({
      target: [templates.tenantId, templates.key],
      set: { body, subject, updatedAt: new Date() },
    });

  revalidatePath("/settings/templates");
}
