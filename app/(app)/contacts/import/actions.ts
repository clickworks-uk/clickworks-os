"use server";

import { revalidatePath } from "next/cache";
import { requireTenant } from "@/lib/auth/guards";
import { analyse, commit } from "@/lib/import";
import type { ImportState } from "./state";

/** Beyond this a paste is more likely a mistake than a contact list. */
const MAX_CHARS = 2_000_000;

async function preview(formData: FormData): Promise<ImportState> {
  const { tenantId } = await requireTenant();

  const text = String(formData.get("csv") ?? "");
  if (!text.trim()) return { step: "paste", error: "Paste the file's contents first." };
  if (text.length > MAX_CHARS) {
    return { step: "paste", error: "That file is too big to import in one go." };
  }

  const analysis = await analyse(tenantId, text);

  if (analysis.outcomes.length === 0) {
    return {
      step: "paste",
      error: "No rows in that — check it has a header line and at least one contact.",
    };
  }
  if (analysis.mapping.name === undefined) {
    return {
      step: "paste",
      error:
        "No name column found. The header row needs one called Name, Customer, Client or Contact.",
    };
  }

  return { step: "preview", text, analysis };
}

async function apply(previous: ImportState): Promise<ImportState> {
  const { tenantId, userId } = await requireTenant();
  if (previous.step !== "preview") return previous;

  /*
    Re-read and re-match from the same text rather than trusting the
    preview, so what is written is decided by the same code that decided
    what to show — and a row that changed underneath in the meantime is
    handled, not assumed away.
  */
  const result = await commit(tenantId, userId, previous.text);

  revalidatePath("/contacts");
  revalidatePath("/");

  return { step: "done", ...result };
}

export async function importAction(
  previous: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const intent = String(formData.get("intent") ?? "preview");
  if (intent === "apply") return apply(previous);
  if (intent === "restart") return { step: "paste" };
  return preview(formData);
}
