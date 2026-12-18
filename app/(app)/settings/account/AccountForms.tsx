"use client";

import { useActionState } from "react";
import {
  changePassword,
  resetTwoFactor,
  type AccountResult,
} from "./actions";

const empty: AccountResult = {};
const field =
  "mt-1.5 w-full rounded-xl border border-line bg-paper px-4 py-2.5 text-[15px] text-ink outline-none focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, empty);

  return (
    <form action={action} className="space-y-4 px-5 py-5">
      <Labelled label="Current password">
        <input type="password" name="current" required autoComplete="current-password" className={field} />
      </Labelled>
      <Labelled label="New password" hint="Twelve characters or more.">
        <input type="password" name="next" required minLength={12} autoComplete="new-password" className={field} />
      </Labelled>
      <Labelled label="New password again">
        <input type="password" name="confirm" required minLength={12} autoComplete="new-password" className={field} />
      </Labelled>
      <Result state={state} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-full bg-ink px-6 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-ink-soft disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {pending ? "Saving…" : "Change password"}
      </button>
    </form>
  );
}

export function TwoFactorForm() {
  const [state, action, pending] = useActionState(resetTwoFactor, empty);

  return (
    <form action={action} className="space-y-4 px-5 py-5">
      <p className="text-[14px] leading-relaxed text-ink-muted">
        Lost the phone your codes are on? Confirm your password and we will
        clear the authenticator. You will set a new one up — with new recovery
        codes — the next time you sign in.
      </p>
      <Labelled label="Your password">
        <input type="password" name="current" required autoComplete="current-password" className={field} />
      </Labelled>
      <Result state={state} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-full border border-line px-6 py-2.5 text-[14px] font-semibold text-ink transition-colors hover:bg-paper-soft disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {pending ? "Resetting…" : "Reset two-factor"}
      </button>
    </form>
  );
}

function Labelled({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-[13px] font-medium text-ink">{label}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-[12px] text-ink-muted">{hint}</span> : null}
    </label>
  );
}

function Result({ state }: { state: AccountResult }) {
  if (state.error) {
    return (
      <p role="alert" className="text-[13px] text-[#8c1d18]">
        {state.error}
      </p>
    );
  }
  if (state.ok) {
    return (
      <p role="status" className="text-[13px] text-[#1b5e30]">
        {state.ok}
      </p>
    );
  }
  return null;
}
