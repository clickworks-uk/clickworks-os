"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { activities, contacts, invoices } from "@/lib/db/schema";
import { requireTenant } from "@/lib/auth/guards";
import { invoiceValues, runAutomation } from "@/lib/automations/engine";
import { money } from "@/lib/format";
import { MAX_CHASES } from "@/lib/invoices";

const uuid = z.uuid();

export async function createInvoice(formData: FormData): Promise<void> {
  const { tenantId, userId } = await requireTenant();

  const description = String(formData.get("description") ?? "").trim();
  const pounds = Number(String(formData.get("amount") ?? "").trim());
  const dueOnRaw = String(formData.get("dueOn") ?? "").trim();
  const contactId = uuid.safeParse(formData.get("contactId"));
  if (!description || !Number.isFinite(pounds) || pounds <= 0) return;

  let linkedContactId: string | null = null;
  if (contactId.success) {
    const [contact] = await db
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, contactId.data), eq(contacts.tenantId, tenantId)))
      .limit(1);
    linkedContactId = contact?.id ?? null;
  }

  /*
    The reference counts this tenant's invoices rather than using a
    timestamp, so a business's numbering reads like a ledger. The unique
    index is on (tenant, reference), so two businesses can both have 0001.
  */
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(invoices)
    .where(eq(invoices.tenantId, tenantId));

  await db.insert(invoices).values({
    tenantId,
    contactId: linkedContactId,
    reference: `INV-${String(count + 1).padStart(4, "0")}`,
    description,
    amountPence: Math.round(pounds * 100),
    status: "draft",
    dueOn: dueOnRaw ? new Date(dueOnRaw) : null,
  });

  if (linkedContactId) {
    await db.insert(activities).values({
      tenantId,
      contactId: linkedContactId,
      kind: "invoice",
      body: `Invoice raised for ${money(Math.round(pounds * 100))}.`,
      userId,
    });
  }

  revalidatePath("/invoices");
}

/** Marks it sent. The chaser only ever looks at sent invoices. */
export async function issueInvoice(formData: FormData): Promise<void> {
  const { tenantId } = await requireTenant();

  const id = uuid.safeParse(formData.get("invoiceId"));
  if (!id.success) return;

  await db
    .update(invoices)
    .set({ status: "sent", issuedOn: new Date() })
    .where(
      and(
        eq(invoices.id, id.data),
        eq(invoices.tenantId, tenantId),
        eq(invoices.status, "draft"),
      ),
    );

  revalidatePath("/invoices");
  revalidatePath("/");
}

export async function markPaid(formData: FormData): Promise<void> {
  const { tenantId, userId } = await requireTenant();

  const id = uuid.safeParse(formData.get("invoiceId"));
  if (!id.success) return;

  const [invoice] = await db
    .update(invoices)
    .set({ status: "paid", paidAt: new Date() })
    .where(and(eq(invoices.id, id.data), eq(invoices.tenantId, tenantId)))
    .returning();
  if (!invoice) return;

  if (invoice.contactId) {
    await db.insert(activities).values({
      tenantId,
      contactId: invoice.contactId,
      kind: "invoice",
      body: `${invoice.reference} paid — ${money(invoice.amountPence, invoice.currency)}.`,
      userId,
    });
  }

  revalidatePath("/invoices");
  revalidatePath("/");
}

/**
 * Drafts the next chaser by hand.
 *
 * The same code the daily sweep runs, so what an owner sees when they press
 * the button is exactly what happens on its own at 8am.
 */
export async function chaseInvoice(formData: FormData): Promise<void> {
  const { tenantId } = await requireTenant();

  const id = uuid.safeParse(formData.get("invoiceId"));
  if (!id.success) return;

  const [invoice] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, id.data), eq(invoices.tenantId, tenantId)))
    .limit(1);

  if (!invoice || invoice.status !== "sent" || !invoice.contactId) return;
  if (invoice.chaseCount >= MAX_CHASES) return;

  const outcome = await runAutomation("invoice_chasing", {
    tenantId,
    contactId: invoice.contactId,
    values: invoiceValues(invoice),
  });

  // Only count a chase that produced something; a skip must not use one up.
  if (outcome.status === "drafted") {
    await db
      .update(invoices)
      .set({ chaseCount: invoice.chaseCount + 1, lastChasedAt: new Date() })
      .where(eq(invoices.id, invoice.id));
  }

  revalidatePath("/invoices");
}
