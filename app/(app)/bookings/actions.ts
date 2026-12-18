"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { activities, bookings, contacts } from "@/lib/db/schema";
import { requireTenant } from "@/lib/auth/guards";
import { bookingValues, runAutomation } from "@/lib/automations/engine";
import { dateAndTime } from "@/lib/format";

const uuid = z.uuid();
const statuses = z.enum(["requested", "confirmed", "completed", "cancelled"]);

/** Half an hour unless the subject says otherwise. */
const DEFAULT_MINUTES = 60;

export async function createBooking(formData: FormData): Promise<void> {
  const { tenantId, userId } = await requireTenant();

  const subject = String(formData.get("subject") ?? "").trim();
  const startsAtRaw = String(formData.get("startsAt") ?? "").trim();
  const contactId = uuid.safeParse(formData.get("contactId"));
  if (!subject || !startsAtRaw) return;

  const startsAt = new Date(startsAtRaw);
  if (Number.isNaN(startsAt.getTime())) return;

  // A contact id from the form is only trusted after it is matched to this
  // tenant — otherwise a booking could be hung off another business's row.
  let linkedContactId: string | null = null;
  if (contactId.success) {
    const [contact] = await db
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, contactId.data), eq(contacts.tenantId, tenantId)))
      .limit(1);
    linkedContactId = contact?.id ?? null;
  }

  const [booking] = await db
    .insert(bookings)
    .values({
      tenantId,
      contactId: linkedContactId,
      subject,
      notes: String(formData.get("notes") ?? "").trim() || null,
      startsAt,
      endsAt: new Date(startsAt.getTime() + DEFAULT_MINUTES * 60 * 1000),
      status: "confirmed",
    })
    .returning();

  if (linkedContactId) {
    await db.insert(activities).values({
      tenantId,
      contactId: linkedContactId,
      kind: "booking",
      body: `Booked in for ${subject} on ${dateAndTime(startsAt)}.`,
      meta: { bookingId: booking.id },
      userId,
    });

    await runAutomation("booking_confirmation", {
      tenantId,
      contactId: linkedContactId,
      values: bookingValues(booking),
    });
  }

  revalidatePath("/bookings");
  revalidatePath("/");
}

export async function reschedule(formData: FormData): Promise<void> {
  const { tenantId, userId } = await requireTenant();

  const id = uuid.safeParse(formData.get("bookingId"));
  const startsAtRaw = String(formData.get("startsAt") ?? "").trim();
  if (!id.success || !startsAtRaw) return;

  const startsAt = new Date(startsAtRaw);
  if (Number.isNaN(startsAt.getTime())) return;

  const [booking] = await db
    .update(bookings)
    .set({
      startsAt,
      endsAt: new Date(startsAt.getTime() + DEFAULT_MINUTES * 60 * 1000),
      // A moved booking needs its reminder again, so the mark is cleared.
      reminderRunAt: null,
    })
    .where(and(eq(bookings.id, id.data), eq(bookings.tenantId, tenantId)))
    .returning();
  if (!booking) return;

  if (booking.contactId) {
    await db.insert(activities).values({
      tenantId,
      contactId: booking.contactId,
      kind: "booking",
      body: `Moved to ${dateAndTime(startsAt)}.`,
      meta: { bookingId: booking.id },
      userId,
    });

    await runAutomation("booking_confirmation", {
      tenantId,
      contactId: booking.contactId,
      values: bookingValues(booking),
    });
  }

  revalidatePath("/bookings");
}

export async function setBookingStatus(formData: FormData): Promise<void> {
  const { tenantId, userId } = await requireTenant();

  const id = uuid.safeParse(formData.get("bookingId"));
  const status = statuses.safeParse(formData.get("status"));
  if (!id.success || !status.success) return;

  const [booking] = await db
    .update(bookings)
    .set({ status: status.data })
    .where(and(eq(bookings.id, id.data), eq(bookings.tenantId, tenantId)))
    .returning();
  if (!booking) return;

  if (booking.contactId) {
    await db.insert(activities).values({
      tenantId,
      contactId: booking.contactId,
      kind: "booking",
      body: `Booking marked ${status.data}.`,
      meta: { bookingId: booking.id },
      userId,
    });

    /*
      Finishing a job is what asks for the review. It drafts, so an unhappy
      customer never gets an automatic "how did we do?" before somebody has
      looked at it.
    */
    if (status.data === "completed") {
      await runAutomation("review_request", {
        tenantId,
        contactId: booking.contactId,
        values: bookingValues(booking),
      });
    }
  }

  revalidatePath("/bookings");
  revalidatePath("/");
}
