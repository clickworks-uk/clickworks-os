"use server";

import { revalidatePath } from "next/cache";
import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { assistantMessages } from "@/lib/db/schema";
import { requireTenant } from "@/lib/auth/guards";
import { ask } from "@/lib/assistant";

export type AskState = {
  error?: string;
  /** Set when the last answer drafted something, so the UI can say so. */
  drafted?: number;
};

export async function askAssistant(
  _previous: AskState,
  formData: FormData,
): Promise<AskState> {
  const { tenantId, userId } = await requireTenant();

  const question = String(formData.get("question") ?? "").trim();
  if (!question) return {};
  if (question.length > 2000) {
    return { error: "That is longer than I can take in one go." };
  }

  const history = await db
    .select({
      role: assistantMessages.role,
      content: assistantMessages.content,
    })
    .from(assistantMessages)
    .where(eq(assistantMessages.tenantId, tenantId))
    .orderBy(asc(assistantMessages.createdAt));

  await db.insert(assistantMessages).values({
    tenantId,
    userId,
    role: "user",
    content: question,
  });

  try {
    const reply = await ask(
      tenantId,
      history.map((row) => ({
        role: row.role === "assistant" ? ("assistant" as const) : ("user" as const),
        content: row.content,
      })),
      question,
    );

    await db.insert(assistantMessages).values({
      tenantId,
      userId,
      role: "assistant",
      content: reply.text,
    });

    revalidatePath("/assistant");
    revalidatePath("/outbox");
    return { drafted: reply.drafted.length };
  } catch (error) {
    // The provider's own words go to the server log, not to the screen and
    // not into the database next to the business's data.
    console.error("Assistant failed", error);
    await db.insert(assistantMessages).values({
      tenantId,
      userId,
      role: "assistant",
      content: "Something went wrong reaching the model. Nothing was drafted.",
    });
    revalidatePath("/assistant");
    return { error: "Something went wrong reaching the model." };
  }
}
