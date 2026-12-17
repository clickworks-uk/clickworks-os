import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  activities,
  automationRuns,
  automations,
  contacts,
  outbox,
  tenants,
  templates,
} from "@/lib/db/schema";
import {
  AUTOMATION_BY_KEY,
  render,
  type AutomationKey,
} from "@/lib/automations/templates";
import { dateAndTime, money, shortDate } from "@/lib/format";

/*
  The engine.

  It has exactly one job and one hard rule: an automation never sends. It
  drafts, and it writes down what it did. A person releases the draft from
  the Outbox. That is why there is no `send` in this file.

  Every call leaves a row in `automationRuns`, including the calls that
  decide to do nothing — "the automation is switched off" and "the contact
  had no phone number" are different answers to an owner asking why their
  customer never heard from them, and both are more useful than silence.
*/

export type TriggerContext = {
  tenantId: string;
  contactId?: string;
  /** Extra placeholder values the trigger knows: booking time, amount. */
  values?: Record<string, string | undefined>;
  /** Overrides the contact's own address. Used by the owner report. */
  toAddress?: string;
};

export type RunOutcome =
  | { status: "drafted"; outboxId: string }
  | { status: "skipped"; reason: string }
  | { status: "failed"; reason: string };

/** Live sending is a Phase 2 adapter; everything is mocked until then. */
export function channelIsLive(channel: string): boolean {
  if (channel === "email") return Boolean(process.env.RESEND_API_KEY);
  if (channel === "whatsapp") return Boolean(process.env.WHATSAPP_TOKEN);
  if (channel === "sms") return Boolean(process.env.TWILIO_AUTH_TOKEN);
  return false;
}

async function log(
  context: TriggerContext,
  key: AutomationKey,
  status: "drafted" | "skipped" | "failed",
  detail: string,
  outboxId?: string,
): Promise<void> {
  await db.insert(automationRuns).values({
    tenantId: context.tenantId,
    key,
    contactId: context.contactId ?? null,
    status,
    detail,
    outboxId: outboxId ?? null,
  });
}

/**
 * Runs one automation for one trigger.
 *
 * Returns what happened rather than throwing, because a caller is usually
 * doing something else that must still succeed — a lead should be saved
 * even if the follow-up could not be drafted.
 */
export async function runAutomation(
  key: AutomationKey,
  context: TriggerContext,
): Promise<RunOutcome> {
  const spec = AUTOMATION_BY_KEY.get(key);
  if (!spec) {
    const reason = `No such automation: ${key}.`;
    await log(context, key, "failed", reason);
    return { status: "failed", reason };
  }

  try {
    const [config] = await db
      .select()
      .from(automations)
      .where(
        and(eq(automations.tenantId, context.tenantId), eq(automations.key, key)),
      )
      .limit(1);

    // No row means it was never set up for this tenant, which is off.
    if (!config || !config.enabled) {
      const reason = "Switched off for this business.";
      await log(context, key, "skipped", reason);
      return { status: "skipped", reason };
    }

    const [tenant] = await db
      .select()
      .from(tenants)
      .where(eq(tenants.id, context.tenantId))
      .limit(1);
    if (!tenant) {
      const reason = "Business not found.";
      await log(context, key, "failed", reason);
      return { status: "failed", reason };
    }

    let contact: typeof contacts.$inferSelect | undefined;
    if (context.contactId) {
      [contact] = await db
        .select()
        .from(contacts)
        .where(
          and(
            eq(contacts.id, context.contactId),
            // The tenant filter is not decoration: a contact id from
            // somewhere else must not become a message from this business.
            eq(contacts.tenantId, context.tenantId),
          ),
        )
        .limit(1);

      if (!contact) {
        const reason = "Contact not found for this business.";
        await log(context, key, "failed", reason);
        return { status: "failed", reason };
      }
    }

    const channel = config.channel;
    const toAddress =
      context.toAddress ??
      (channel === "email" ? contact?.email : contact?.phone) ??
      "";

    if (!toAddress) {
      const reason =
        channel === "email"
          ? "No email address on the contact."
          : "No phone number on the contact.";
      await log(context, key, "skipped", reason);
      return { status: "skipped", reason };
    }

    // A tenant's own wording wins over the default.
    const [custom] = await db
      .select()
      .from(templates)
      .where(and(eq(templates.tenantId, context.tenantId), eq(templates.key, key)))
      .limit(1);

    const values: Record<string, string | undefined> = {
      business: tenant.name,
      businessPhone: tenant.contactPhone ?? "",
      businessEmail: tenant.contactEmail ?? "",
      reviewLink: tenant.websiteUrl ? `${tenant.websiteUrl}/review` : "",
      name: contact?.name ?? "",
      firstName: contact?.name?.trim().split(/\s+/)[0] ?? "",
      ...context.values,
    };

    const body = render(custom?.body ?? spec.body, values);
    const subject = custom?.subject ?? spec.subject;

    const [draft] = await db
      .insert(outbox)
      .values({
        tenantId: context.tenantId,
        contactId: context.contactId ?? null,
        channel,
        toAddress,
        subject: subject ? render(subject, values) : null,
        body,
        status: "draft",
        author: "automation",
        automationKey: key,
        mock: !channelIsLive(channel),
      })
      .returning({ id: outbox.id });

    await log(
      context,
      key,
      "drafted",
      `Drafted a ${channel} message to ${toAddress}, waiting for approval.`,
      draft.id,
    );

    if (context.contactId) {
      await db.insert(activities).values({
        tenantId: context.tenantId,
        contactId: context.contactId,
        kind: "automation",
        body: `${spec.label} drafted a ${channel} message.`,
        meta: { outboxId: draft.id, key },
      });
    }

    return { status: "drafted", outboxId: draft.id };
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : "The automation threw an error.";
    await log(context, key, "failed", reason);
    return { status: "failed", reason };
  }
}

/* ---- the helpers triggers use, so callers do not format values ---- */

export function bookingValues(booking: {
  startsAt: Date;
  subject: string;
}): Record<string, string> {
  return {
    bookingWhen: dateAndTime(booking.startsAt),
    bookingSubject: booking.subject,
  };
}

export function invoiceValues(invoice: {
  reference: string;
  amountPence: number;
  currency: string;
  dueOn: Date | null;
}): Record<string, string> {
  return {
    reference: invoice.reference,
    amount: money(invoice.amountPence, invoice.currency),
    dueDate: shortDate(invoice.dueOn),
  };
}
