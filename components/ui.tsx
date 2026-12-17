import { clsx } from "@/lib/clsx";

/** The card every screen is built from. */
export function Panel({
  title,
  description,
  action,
  children,
  className,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={clsx(
        "rounded-2xl border border-line bg-paper shadow-soft",
        className,
      )}
    >
      {title ? (
        <header className="flex flex-wrap items-start gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="font-retro text-[16px] tracking-tight text-ink">
              {title}
            </h2>
            {description ? (
              <p className="mt-0.5 text-[13px] text-ink-muted">{description}</p>
            ) : null}
          </div>
          {action}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-5 py-10 text-center text-[13px] text-ink-muted">
      {children}
    </p>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "warn" | "bad";
}) {
  return (
    <div className="rounded-2xl border border-line bg-paper px-5 py-4">
      <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-ink-muted">
        {label}
      </p>
      <p
        className={clsx(
          "mt-1.5 text-[26px] font-semibold tracking-tight",
          tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "text-ink",
        )}
      >
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-[12px] text-ink-muted">{hint}</p> : null}
    </div>
  );
}

const BADGES: Record<string, string> = {
  // pipeline
  new: "bg-[#e7f0fe] text-[#0750b8]",
  contacted: "bg-paper-soft text-ink-muted",
  booked: "bg-ok-soft text-ok",
  quoted: "bg-warn-soft text-warn",
  won: "bg-ok-soft text-ok",
  lost: "bg-paper-soft text-ink-muted",
  // outbox and runs
  draft: "bg-warn-soft text-warn",
  approved: "bg-[#e7f0fe] text-[#0750b8]",
  sent: "bg-ok-soft text-ok",
  failed: "bg-bad-soft text-bad",
  discarded: "bg-paper-soft text-ink-muted",
  drafted: "bg-warn-soft text-warn",
  skipped: "bg-paper-soft text-ink-muted",
  // bookings and invoices
  requested: "bg-warn-soft text-warn",
  confirmed: "bg-ok-soft text-ok",
  completed: "bg-ok-soft text-ok",
  cancelled: "bg-paper-soft text-ink-muted",
  paid: "bg-ok-soft text-ok",
  void: "bg-paper-soft text-ink-muted",
};

/** Brand names the CSS `capitalize` would otherwise mangle. */
const LABELS: Record<string, string> = {
  whatsapp: "WhatsApp",
  sms: "SMS",
  email: "Email",
};

export function Badge({ status, label }: { status: string; label?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-medium first-letter:uppercase",
        BADGES[status] ?? "bg-paper-soft text-ink-muted",
      )}
    >
      {label ?? LABELS[status] ?? status.replace(/_/g, " ")}
    </span>
  );
}

export const INPUT =
  "w-full rounded-xl border border-line bg-paper px-4 py-2.5 text-[15px] text-ink outline-none transition-colors focus:border-accent";

export const BUTTON =
  "inline-flex items-center justify-center rounded-full bg-ink px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-ink-soft disabled:opacity-60";

export const BUTTON_ACCENT =
  "inline-flex items-center justify-center rounded-full bg-accent px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-accent-strong disabled:opacity-60";

export const BUTTON_QUIET =
  "inline-flex items-center justify-center rounded-full border border-line px-4 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-paper-soft disabled:opacity-60";
