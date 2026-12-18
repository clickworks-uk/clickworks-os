"use client";

import { useActionState } from "react";
import Link from "next/link";
import { onboardAction } from "./actions";
import { initialOnboardState } from "./state";
import { Panel, INPUT, BUTTON, BUTTON_QUIET } from "@/components/ui";

export function OnboardForm() {
  const [state, action, pending] = useActionState(onboardAction, initialOnboardState);

  if (state.step === "done") {
    return (
      <Panel title={`${state.business} is set up`}>
        <div className="space-y-5 px-5 py-5">
          {/*
            The password exists in readable form exactly here, exactly
            once. It is hashed in the database and never logged, so there
            is no second chance to read it — which is worth saying plainly
            rather than letting someone navigate away and find out.
          */}
          <div className="rounded-xl border border-warn/30 bg-warn-soft px-4 py-3">
            <p className="text-[13px] font-semibold text-warn">
              Copy this now — it is not shown again
            </p>
            <dl className="mt-2 space-y-1 text-[14px]">
              <div className="flex gap-2">
                <dt className="text-ink-muted">Sign in:</dt>
                <dd className="font-mono text-ink">{state.ownerEmail}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-ink-muted">Password:</dt>
                <dd className="font-mono font-semibold text-ink">{state.password}</dd>
              </div>
            </dl>
            <p className="mt-2 text-[12px] leading-relaxed text-warn">
              Send it over something other than email. They set up two-factor
              on first sign-in and change it in their Settings.
            </p>
          </div>

          <div>
            <h3 className="font-retro text-[15px] tracking-tight text-ink">
              Their lead capture
            </h3>
            <dl className="mt-2 space-y-1 text-[13px]">
              <div className="flex flex-wrap gap-2">
                <dt className="text-ink-muted">Form:</dt>
                <dd className="font-mono text-ink">/enquiry?for={state.slug}</dd>
              </div>
              <div className="flex flex-wrap gap-2">
                <dt className="text-ink-muted">Webhook tenant:</dt>
                <dd className="font-mono text-ink">{state.slug}</dd>
              </div>
              <div className="flex flex-wrap gap-2">
                <dt className="text-ink-muted">Subdomain, once DNS is live:</dt>
                <dd className="font-mono text-ink">{state.slug}.&lt;your domain&gt;</dd>
              </div>
            </dl>
          </div>

          <div>
            <h3 className="font-retro text-[15px] tracking-tight text-ink">
              What happens next
            </h3>
            <ol className="mt-2 space-y-1 text-[13px] leading-relaxed text-ink-muted">
              <li>
                1. All nine automations are <strong className="text-ink">off</strong> and
                every channel is mocked. Nothing can reach a customer yet.
              </li>
              <li>2. Fill in their knowledge base: services, prices, hours, the usual questions.</li>
              <li>3. Edit the templates so they sound like the business, not like us.</li>
              <li>4. Switch one automation on. Watch the Outbox with them for a week.</li>
              <li>5. Only then connect a real channel, one at a time.</li>
            </ol>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link href={`/agency/${state.tenantId}`} className={BUTTON}>
              Open {state.business}
            </Link>
            <Link href="/agency/new" className={BUTTON_QUIET}>
              Add another
            </Link>
          </div>
        </div>
      </Panel>
    );
  }

  return (
    <Panel title="The business">
      <form action={action} className="space-y-4 px-5 py-5">
        <Field
          label="Business name"
          name="business"
          required
          placeholder="Acme Plumbing"
          hint="This is what every message signs off as, and it sets their web address."
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Owner's name" name="ownerName" required placeholder="Jo Bloggs" />
          <Field
            label="Owner's email"
            name="ownerEmail"
            type="email"
            required
            placeholder="jo@acme.co.uk"
            hint="Their sign-in."
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone" name="phone" placeholder="0121 496 0000" />
          <Field label="Website" name="website" placeholder="https://acme.co.uk" />
        </div>

        <Field
          label="Opening hours"
          name="hours"
          placeholder="Mon–Fri 8am–6pm, Sat 8am–1pm"
        />

        {state.error ? (
          <p role="alert" className="text-[13px] text-bad">
            {state.error}
          </p>
        ) : null}

        <button type="submit" disabled={pending} className={BUTTON}>
          {pending ? "Setting up…" : "Create the client"}
        </button>

        <p className="text-[12px] leading-relaxed text-ink-muted">
          Everything starts switched off. Nothing can reach one of their
          customers until you turn an automation on and connect a channel.
        </p>
      </form>
    </Panel>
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
      <input {...props} className={`${INPUT} mt-1.5`} />
      {hint ? (
        <span className="mt-1 block text-[12px] text-ink-muted">{hint}</span>
      ) : null}
    </label>
  );
}
