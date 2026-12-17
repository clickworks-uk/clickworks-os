import type { automationKeyEnum, channelEnum } from "@/lib/db/schema";

export type AutomationKey = (typeof automationKeyEnum.enumValues)[number];
export type Channel = (typeof channelEnum.enumValues)[number];

/**
 * What each workflow does, and what it says by default.
 *
 * A tenant can edit the body in Settings; this is what they start with.
 * Placeholders are `{{name}}` style and filled by `render` below — anything
 * the data does not supply is left blank rather than printed raw, because
 * "Hi {{name}}" going out to a customer is worse than "Hi".
 */
export type AutomationSpec = {
  key: AutomationKey;
  label: string;
  /** One line the owner reads on the toggle. */
  what: string;
  /** When it runs, in plain words. */
  when: string;
  channel: Channel;
  delayMinutes: number;
  subject?: string;
  body: string;
};

export const AUTOMATIONS: AutomationSpec[] = [
  {
    key: "instant_lead_followup",
    label: "Instant lead follow-up",
    what: "Replies to a new enquiry while they are still on their phone.",
    when: "The moment a lead arrives from the website or a webhook.",
    channel: "whatsapp",
    delayMinutes: 0,
    body:
      "Hi {{firstName}}, thanks for getting in touch with {{business}}. " +
      "We have got your enquiry and will come back to you shortly. " +
      "If it is urgent, call us on {{businessPhone}}.",
  },
  {
    key: "missed_call_text_back",
    label: "Missed-call text back",
    what: "Texts anyone whose call you could not answer.",
    when: "When a missed call is reported by the phone system webhook.",
    channel: "sms",
    delayMinutes: 0,
    body:
      "Hi, this is {{business}}. Sorry we missed your call — we were on a job. " +
      "Reply here and we will get straight back to you.",
  },
  {
    key: "booking_confirmation",
    label: "Booking confirmation",
    what: "Confirms the date and time as soon as a booking is made.",
    when: "Immediately after a booking is created.",
    channel: "whatsapp",
    delayMinutes: 0,
    body:
      "Hi {{firstName}}, you are booked in with {{business}} for " +
      "{{bookingWhen}}. {{bookingSubject}}. Reply here if you need to change it.",
  },
  {
    key: "booking_reminder",
    label: "Booking reminder",
    what: "Reminds them the day before, so they turn up.",
    when: "24 hours before the appointment starts.",
    channel: "sms",
    delayMinutes: 0,
    body:
      "Reminder from {{business}}: we will see you {{bookingWhen}}. " +
      "Reply here if anything has changed.",
  },
  {
    key: "quote_followup",
    label: "Quote follow-up",
    what: "Chases a quote that has gone quiet.",
    when: "Two days after a contact is moved to Quoted and not moved on.",
    channel: "whatsapp",
    delayMinutes: 0,
    body:
      "Hi {{firstName}}, just checking you got the quote from {{business}} " +
      "for {{amount}}. Happy to go through it or adjust anything — any questions?",
  },
  {
    key: "invoice_chasing",
    label: "Invoice chasing",
    what: "Asks for payment on an overdue invoice, politely, and stops after three.",
    when: "Each day an invoice is past its due date, up to three times.",
    channel: "email",
    delayMinutes: 0,
    subject: "Invoice {{reference}} from {{business}}",
    body:
      "Hi {{firstName}}, a quick reminder that invoice {{reference}} for " +
      "{{amount}} was due on {{dueDate}}. If it is already on its way, thank " +
      "you — please ignore this. Otherwise you can reply here with any questions.",
  },
  {
    key: "review_request",
    label: "Review request",
    what: "Asks for a review once the job is done.",
    when: "When a booking is marked completed.",
    channel: "whatsapp",
    delayMinutes: 0,
    body:
      "Hi {{firstName}}, thanks for choosing {{business}}. If you were happy " +
      "with the work, a quick review makes a real difference to a small " +
      "business: {{reviewLink}}",
  },
  {
    key: "cold_lead_reactivation",
    label: "Cold-lead reactivation",
    what: "Comes back to leads nobody has spoken to in a fortnight.",
    when: "Daily, for anyone not contacted in 14 days and not Won or Lost.",
    channel: "whatsapp",
    delayMinutes: 0,
    body:
      "Hi {{firstName}}, {{business}} here. We spoke a little while ago and I " +
      "did not want to leave it hanging — is this something you still need a " +
      "hand with?",
  },
  {
    key: "weekly_owner_report",
    label: "Weekly owner report",
    what: "Emails you what happened this week and what is waiting.",
    when: "Monday mornings.",
    channel: "email",
    delayMinutes: 0,
    subject: "{{business}} — your week",
    body:
      "Here is where {{business}} stands.\n\n{{summary}}\n\n" +
      "Open the dashboard for the detail.",
  },
];

export const AUTOMATION_BY_KEY = new Map(AUTOMATIONS.map((a) => [a.key, a]));

/**
 * Fills `{{placeholders}}`.
 *
 * An unknown or empty placeholder becomes an empty string, never the raw
 * `{{token}}`: a half-rendered template reaching a customer reads as broken
 * software, and the gap at least reads as a typo.
 */
export function render(template: string, values: Record<string, string | undefined>): string {
  return template
    .replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "")
    // Collapse the double spaces an empty placeholder leaves behind.
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
