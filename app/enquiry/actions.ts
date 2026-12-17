"use server";

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { createLead } from "@/lib/leads";

export type EnquiryState = { ok?: string; error?: string };

/*
  The public form. No session, by design — this is the page a stranger
  lands on. The tenant comes from the slug in the URL, and the honeypot
  drops the bots.
*/
export async function submitEnquiry(
  _previous: EnquiryState,
  formData: FormData,
): Promise<EnquiryState> {
  // Hidden from people and from assistive technology; only a bot fills it.
  if (String(formData.get("website") ?? "")) return { ok: "Thanks — that is in." };

  const slug = String(formData.get("tenant") ?? "").trim();
  if (!slug) return { error: "This form is not set up correctly." };

  const [tenant] = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.slug, slug))
    .limit(1);
  if (!tenant) return { error: "This form is not set up correctly." };

  const result = await createLead(tenant.id, {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    message: String(formData.get("message") ?? ""),
    source: "Website enquiry",
  });

  if (!result.ok) return { error: result.error };
  return { ok: "Thanks — that is in. We will come back to you shortly." };
}
