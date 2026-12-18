"use server";

import { revalidatePath } from "next/cache";
import { requireAgency } from "@/lib/auth/guards";
import { createClient } from "@/lib/onboarding";
import type { OnboardState } from "./state";

/**
 * Creates a client.
 *
 * requireAgency first, because a server action is a public HTTP endpoint
 * with a hard-to-guess name rather than a private function — a client's
 * owner must not be able to mint tenants by posting to it.
 */
export async function onboardAction(
  _previous: OnboardState,
  formData: FormData,
): Promise<OnboardState> {
  await requireAgency();

  const business = String(formData.get("business") ?? "");
  const ownerName = String(formData.get("ownerName") ?? "");
  const ownerEmail = String(formData.get("ownerEmail") ?? "");

  const result = await createClient({
    business,
    ownerName,
    ownerEmail,
    phone: String(formData.get("phone") ?? ""),
    website: String(formData.get("website") ?? ""),
    hours: String(formData.get("hours") ?? ""),
  });

  if (!result.ok) return { step: "form", error: result.error };

  revalidatePath("/agency");

  return {
    step: "done",
    business: business.trim(),
    slug: result.slug,
    tenantId: result.tenantId,
    ownerEmail: ownerEmail.trim().toLowerCase(),
    password: result.password,
  };
}
