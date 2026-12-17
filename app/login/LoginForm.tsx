"use client";

import { useActionState } from "react";
import Image from "next/image";
import { loginAction } from "./actions";
import { initialLoginState, type LoginState } from "./state";

type EnrolState = Extract<LoginState, { step: "enrol" }>;

export function LoginForm() {
  const [state, formAction, pending] = useActionState(
    loginAction,
    initialLoginState,
  );

  const error = state.error;

  return (
    <form action={formAction} className="space-y-5">
      {state.step === "password" ? (
        <>
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="username"
            autoFocus
          />
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
          />
          <input type="hidden" name="intent" value="password" />
        </>
      ) : (
        <>
          {state.step === "enrol" ? <Enrolment state={state} /> : null}

          <Field
            label="Six-digit code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            hint={
              state.step === "enrol"
                ? "From your authenticator app, once you have scanned the code above."
                : "From your authenticator app, or one of your recovery codes."
            }
          />
          <input type="hidden" name="intent" value="code" />
          <input type="hidden" name="challenge" value={state.challenge} />
        </>
      )}

      {error ? (
        <p
          role="alert"
          className="rounded-xl bg-[#fdeceb] px-4 py-3 text-[13px] text-[#8c1d18]"
        >
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full bg-accent px-6 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-accent-strong disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {pending
          ? "Checking…"
          : state.step === "password"
            ? "Continue"
            : "Sign in"}
      </button>
    </form>
  );
}

function Enrolment({ state }: { state: EnrolState }) {
  return (
    <div className="space-y-5 rounded-2xl border border-line bg-paper p-5">
      <div>
        <h2 className="text-[15px] font-semibold text-ink">
          Set up two-factor authentication
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
          Scan this with Google Authenticator, 1Password, or any other
          authenticator app. You will need a code from it every time you sign
          in.
        </p>
      </div>

      <Image
        src={state.qr}
        alt="QR code for setting up two-factor authentication"
        width={180}
        height={180}
        unoptimized
        className="rounded-xl border border-line"
      />

      <p className="text-[12px] text-ink-muted">
        Cannot scan it? Enter this key by hand:{" "}
        <code className="break-all font-mono text-[12px] text-ink">
          {state.secret}
        </code>
      </p>

      <div className="rounded-xl bg-paper-soft p-4">
        <h3 className="text-[13px] font-semibold text-ink">
          Recovery codes — save these now
        </h3>
        <p className="mt-1 text-[12px] leading-relaxed text-ink-muted">
          Each one works once, and only if you lose your phone. This is the
          only time they are shown.
        </p>
        <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-[12px] text-ink">
          {state.codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  ...props
}: { label: string; hint?: string } & React.ComponentProps<"input">) {
  return (
    <label className="block">
      <span className="text-[13px] font-medium text-ink">{label}</span>
      <input
        {...props}
        required
        className="mt-1.5 w-full rounded-xl border border-line bg-paper px-4 py-2.5 text-[15px] text-ink outline-none transition-colors focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      />
      {hint ? <span className="mt-1.5 block text-[12px] text-ink-muted">{hint}</span> : null}
    </label>
  );
}
