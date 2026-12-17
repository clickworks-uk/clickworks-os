"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { activities, contacts } from "@/lib/db/schema";
import { requireTenant } from "@/lib/auth/guards";
import { runAutomation } from "@/lib/automations/engine";
import { money, STAGE_LABELS } from "@/lib/format";

/*
  Staff writes. Every one re-checks the session, because a server action is
  a public HTTP endpoint with a hard-to-guess name, not a private function —
  and every statement filters on the tenant from that session, never on an
  id the form supplied.
*/

const uuid = z.uuid();
const stages = z.enum(["new", "contacted", "booked", "quoted", "won", "lost"]);

export async function addContact(formData: FormData): Promise<void> {
  const { tenantId, userId } = await requireTenant();

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  if (!name) return;

  const [contact] = await db
    .insert(contacts)
    .values({
      tenantId,
      name,
      email: email || null,
      phone: phone || null,
      source: String(formData.get("source") ?? "").trim() || "Added by hand",
      notes: String(formData.get("notes") ?? "").trim() || null,
    })
    .returning({ id: contacts.id });

  await db.insert(activities).values({
    tenantId,
    contactId: contact.id,
    kind: "note",
    body: "Added to the pipeline.",
    userId,
  });

  revalidatePath("/contacts");
  redirect(`/contacts/${contact.id}`);
}

export async function setStage(formData: FormData): Promise<void> {
  const { tenantId, userId } = await requireTenant();

  const id = uuid.safeParse(formData.get("contactId"));
  const stage = stages.safeParse(formData.get("stage"));
  if (!id.success || !stage.success) return;

  const [before] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, id.data), eq(contacts.tenantId, tenantId)))
    .limit(1);
  if (!before || before.stage === stage.data) return;

  await db
    .update(contacts)
    .set({ stage: stage.data })
    .where(and(eq(contacts.id, id.data), eq(contacts.tenantId, tenantId)));

  await db.insert(activities).values({
    tenantId,
    contactId: id.data,
    kind: "stage_change",
    body: `Moved from ${STAGE_LABELS[before.stage]} to ${STAGE_LABELS[stage.data]}.`,
    meta: { from: before.stage, to: stage.data },
    userId,
  });

  /*
    Moving someone to Quoted is what starts the quote chase. The automation
    drafts; it does not send, so this cannot surprise a customer.
  */
  if (stage.data === "quoted") {
    await runAutomation("quote_followup", {
      tenantId,
      contactId: id.data,
      values: {
        amount: before.valuePence ? money(before.valuePence) : "the quote",
      },
    });
  }

  revalidatePath(`/contacts/${id.data}`);
  revalidatePath("/contacts");
}

export async function addNote(formData: FormData): Promise<void> {
  const { tenantId, userId } = await requireTenant();

  const id = uuid.safeParse(formData.get("contactId"));
  const body = String(formData.get("body") ?? "").trim();
  if (!id.success || !body) return;

  // The tenant check is on the read, so a note cannot be attached to
  // somebody else's contact by posting their id.
  const [contact] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.id, id.data), eq(contacts.tenantId, tenantId)))
    .limit(1);
  if (!contact) return;

  await db.insert(activities).values({
    tenantId,
    contactId: id.data,
    kind: "note",
    body,
    userId,
  });

  revalidatePath(`/contacts/${id.data}`);
}

export async function setValue(formData: FormData): Promise<void> {
  const { tenantId } = await requireTenant();

  const id = uuid.safeParse(formData.get("contactId"));
  const pounds = Number(String(formData.get("value") ?? "").trim());
  if (!id.success || !Number.isFinite(pounds) || pounds < 0) return;

  await db
    .update(contacts)
    // Entered in pounds, stored in pence.
    .set({ valuePence: Math.round(pounds * 100) })
    .where(and(eq(contacts.id, id.data), eq(contacts.tenantId, tenantId)));

  revalidatePath(`/contacts/${id.data}`);
}
