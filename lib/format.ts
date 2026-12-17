/** Pence to "£1,600.00". Money is an integer; only the display is decimal. */
export function money(pence: number, currency = "GBP"): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(
    pence / 100,
  );
}

const LONDON = "Europe/London";

export function shortDate(value: Date | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: LONDON,
  }).format(value);
}

export function dateAndTime(value: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: LONDON,
  }).format(value);
}

export function timeOnly(value: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: LONDON,
  }).format(value);
}

/** "3 days ago", "in 2 hours" — for timelines and cold-lead counts. */
export function relative(value: Date): string {
  const seconds = Math.round((value.getTime() - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["second", 60],
    ["minute", 60],
    ["hour", 24],
    ["day", 7],
    ["week", 4.35],
    ["month", 12],
  ];

  let amount = seconds;
  for (const [unit, size] of steps) {
    if (Math.abs(amount) < size) return formatter.format(Math.round(amount), unit);
    amount /= size;
  }
  return formatter.format(Math.round(amount), "year");
}

export const STAGE_LABELS: Record<string, string> = {
  new: "New",
  contacted: "Contacted",
  booked: "Booked",
  quoted: "Quoted",
  won: "Won",
  lost: "Lost",
};

export const AUTOMATION_LABELS: Record<string, string> = {
  instant_lead_followup: "Instant lead follow-up",
  missed_call_text_back: "Missed-call text back",
  booking_confirmation: "Booking confirmation",
  booking_reminder: "Booking reminder",
  quote_followup: "Quote follow-up",
  invoice_chasing: "Invoice chasing",
  review_request: "Review request",
  cold_lead_reactivation: "Cold-lead reactivation",
  weekly_owner_report: "Weekly owner report",
};
