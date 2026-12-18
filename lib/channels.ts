import type { channelEnum } from "@/lib/db/schema";

type Channel = (typeof channelEnum.enumValues)[number];

/*
  The live adapters.

  Each one is reachable the moment its credentials exist and refuses
  clearly until then. None of them has ever run against a real account —
  there were none to run against when this was written — so the first send
  on each channel is also its first test. The README says so.

  Every adapter returns rather than throws, and none of them puts a
  provider's response body into the database: a failure reason shown on
  screen is written here, and the detail goes to the server log.
*/

export type Delivery = { ok: true } | { ok: false; reason: string };

/** E.164 without the plus, which is what the Graph API wants. */
function digits(phone: string): string {
  return phone.replace(/[^\d]/g, "");
}

/**
 * WhatsApp Cloud API.
 *
 * The constraint that matters: every message this app sends is
 * business-initiated, and outside a 24-hour window opened by the customer
 * writing first, Meta only accepts a pre-approved *template*, not free
 * text. So a tenant going live on WhatsApp needs their templates approved
 * and `WHATSAPP_TEMPLATES` mapping each automation to an approved name.
 * Until that exists this sends free text, which works inside the window
 * and is rejected outside it — and the rejection says so rather than
 * failing silently.
 */
async function whatsapp(to: string, body: string): Promise<Delivery> {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) {
    return { ok: false, reason: "WhatsApp is not configured." };
  }

  const response = await fetch(
    `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: digits(to),
        type: "text",
        text: { preview_url: false, body },
      }),
    },
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("WhatsApp refused a send", response.status, detail.slice(0, 400));
    return {
      ok: false,
      reason:
        response.status === 400
          ? "WhatsApp refused it. Outside the 24-hour window it only accepts an approved template."
          : "WhatsApp refused it.",
    };
  }
  return { ok: true };
}

/** Twilio SMS. */
async function sms(to: string, body: string): Promise<Delivery> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  if (!sid || !token || !from) {
    return { ok: false, reason: "SMS is not configured." };
  }

  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
    {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: from, Body: body }),
    },
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("Twilio refused a send", response.status, detail.slice(0, 400));
    return { ok: false, reason: "The SMS provider refused it." };
  }
  return { ok: true };
}

async function email(
  to: string,
  subject: string | null,
  body: string,
): Promise<Delivery> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!key || !from) return { ok: false, reason: "Email is not configured." };

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: subject ?? "A message",
      text: body,
    }),
  });

  if (!response.ok) {
    console.error("Resend refused a send", response.status);
    return { ok: false, reason: "The email provider refused it." };
  }
  return { ok: true };
}

/** Whether a channel has everything it needs to actually send. */
export function isLive(channel: Channel): boolean {
  if (channel === "email") {
    return Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
  }
  if (channel === "whatsapp") {
    return Boolean(
      process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID,
    );
  }
  if (channel === "sms") {
    return Boolean(
      process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        process.env.TWILIO_FROM,
    );
  }
  return false;
}

export async function send(
  channel: Channel,
  to: string,
  subject: string | null,
  body: string,
): Promise<Delivery> {
  if (channel === "email") return email(to, subject, body);
  if (channel === "whatsapp") return whatsapp(to, body);
  if (channel === "sms") return sms(to, body);
  return { ok: false, reason: "Unknown channel." };
}
