import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { activities, contacts, tenants } from "@/lib/db/schema";
import { runAutomation } from "@/lib/automations/engine";

/*
  Where a lead comes in: the public form and the webhook both land here, so
  there is one path and one set of rules rather than two that drift.
*/

export const leadInput = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  message: z.string().trim().max(4000).optional().or(z.literal("")),
  source: z.string().trim().max(60).optional(),
});

export type LeadInput = z.infer<typeof leadInput>;

export type LeadResult =
  | { ok: true; contactId: string; followUp: string }
  | { ok: false; error: string };

/**
 * Creates the contact, then asks the engine to draft a follow-up.
 *
 * The follow-up never blocks the lead: if the automation is off or the
 * draft fails, the lead is still saved and the reason is in the run log.
 * Losing an enquiry because a message could not be written would be the
 * worst possible trade.
 */
export async function createLead(
  tenantId: string,
  input: LeadInput,
): Promise<LeadResult> {
  const parsed = leadInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "That enquiry was not complete enough to save." };
  }

  const [tenant] = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  if (!tenant) return { ok: false, error: "Unknown business." };

  const { name, email, phone, message, source } = parsed.data;
  if (!email && !phone) {
    return { ok: false, error: "An enquiry needs an email address or a phone number." };
  }

  const [contact] = await db
    .insert(contacts)
    .values({
      tenantId,
      name,
      email: email || null,
      phone: phone || null,
      source: source || "Website enquiry",
      stage: "new",
      notes: message || null,
    })
    .returning();

  await db.insert(activities).values({
    tenantId,
    contactId: contact.id,
    kind: "message_in",
    body: message || "Enquiry received with no message.",
    meta: { source: source || "Website enquiry" },
  });

  const outcome = await runAutomation("instant_lead_followup", {
    tenantId,
    contactId: contact.id,
  });

  const followUp =
    outcome.status === "drafted"
      ? "A follow-up is drafted and waiting for approval."
      : outcome.status === "skipped"
        ? `No follow-up drafted: ${outcome.reason}`
        : `The follow-up failed: ${outcome.reason}`;

  return { ok: true, contactId: contact.id, followUp };
}
