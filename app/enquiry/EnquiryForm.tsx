"use client";

import { useActionState } from "react";
import { submitEnquiry, type EnquiryState } from "./actions";
import { INPUT, BUTTON_ACCENT } from "@/components/ui";

const empty: EnquiryState = {};

export function EnquiryForm({ tenant }: { tenant: string }) {
  const [state, action, pending] = useActionState(submitEnquiry, empty);

  if (state.ok) {
    return (
      <p role="status" className="text-[15px] leading-relaxed text-ink">
        {state.ok}
      </p>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="tenant" value={tenant} />

      <label className="block">
        <span className="text-[13px] font-medium text-ink">Your name</span>
        <input name="name" required autoComplete="name" className={`${INPUT} mt-1.5`} />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-[13px] font-medium text-ink">Phone</span>
          <input name="phone" type="tel" autoComplete="tel" className={`${INPUT} mt-1.5`} />
        </label>
        <label className="block">
          <span className="text-[13px] font-medium text-ink">Email</span>
          <input name="email" type="email" autoComplete="email" className={`${INPUT} mt-1.5`} />
        </label>
      </div>

      <label className="block">
        <span className="text-[13px] font-medium text-ink">What do you need?</span>
        <textarea name="message" rows={5} className={`${INPUT} mt-1.5`} />
      </label>

      {/* Spam trap: hidden from sight, from assistive tech and from tab order. */}
      <div aria-hidden="true" className="hidden">
        <label htmlFor="website">Leave this field empty</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>

      {state.error ? (
        <p role="alert" className="text-[13px] text-bad">
          {state.error}
        </p>
      ) : null}

      <button type="submit" disabled={pending} className={`${BUTTON_ACCENT} w-full`}>
        {pending ? "Sending…" : "Send enquiry"}
      </button>

      <p className="text-[12px] leading-relaxed text-ink-muted">
        One of us will come back to you. We only use these details to answer
        your enquiry.
      </p>
    </form>
  );
}
