"use server";

import { revalidatePath } from "next/cache";
import { requireTenant } from "@/lib/auth/guards";
import { runScenario, type Step } from "@/lib/demo";

export type ScenarioState = { steps?: Step[]; error?: string };

/**
 * Plays the whole story through the real code paths.
 *
 * Pressing the button is the approval for the batch — it is recorded
 * against the person who pressed it, every channel is mocked, and the
 * scenario refuses to run on anything but a demo business.
 */
export async function playScenario(
  _previous: ScenarioState,
  _formData: FormData,
): Promise<ScenarioState> {
  const { tenantId, userId } = await requireTenant();

  const result = await runScenario(tenantId, userId);

  revalidatePath("/");
  revalidatePath("/contacts");
  revalidatePath("/outbox");
  revalidatePath("/bookings");
  revalidatePath("/invoices");

  if (!result.ok) return { error: result.error, steps: result.steps };
  return { steps: result.steps };
}
