"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { knowledge } from "@/lib/db/schema";
import { requireTenant } from "@/lib/auth/guards";

const uuid = z.uuid();

/*
  What the assistant is allowed to know.

  Plain text on purpose. One business's services, prices and hours are small
  enough to hand to the model whole, which is cheaper than a vector store
  and — more usefully — auditable: an owner can read exactly what the
  assistant was told, which is not true of embeddings.
*/

export async function addNote(formData: FormData): Promise<void> {
  const { tenantId } = await requireTenant();

  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!title || !body) return;

  await db.insert(knowledge).values({ tenantId, title, body });
  revalidatePath("/knowledge");
}

export async function updateNote(formData: FormData): Promise<void> {
  const { tenantId } = await requireTenant();

  const id = uuid.safeParse(formData.get("noteId"));
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!id.success || !title || !body) return;

  await db
    .update(knowledge)
    .set({ title, body, updatedAt: new Date() })
    .where(and(eq(knowledge.id, id.data), eq(knowledge.tenantId, tenantId)));

  revalidatePath("/knowledge");
}

export async function removeNote(formData: FormData): Promise<void> {
  const { tenantId } = await requireTenant();

  const id = uuid.safeParse(formData.get("noteId"));
  if (!id.success) return;

  await db
    .delete(knowledge)
    .where(and(eq(knowledge.id, id.data), eq(knowledge.tenantId, tenantId)));

  revalidatePath("/knowledge");
}
