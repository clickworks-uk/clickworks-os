"use client";

import { useActionState } from "react";
import Link from "next/link";
import { importAction } from "./actions";
import { initialImportState } from "./state";
import { Panel, Empty, INPUT, BUTTON, BUTTON_ACCENT, BUTTON_QUIET } from "@/components/ui";

const ACTION_STYLES: Record<string, string> = {
  create: "bg-ok-soft text-ok",
  update: "bg-[#e7f0fe] text-[#0750b8]",
  skip: "bg-paper-soft text-ink-muted",
  error: "bg-bad-soft text-bad",
};

export function ImportForm() {
  const [state, action, pending] = useActionState(importAction, initialImportState);

  if (state.step === "done") {
    return (
      <Panel title="Imported">
        <div className="space-y-4 px-5 py-5">
          <ul className="space-y-1 text-[14px] text-ink">
            <li>{state.created} added.</li>
            <li>{state.updated} already here, details filled in.</li>
            {state.skipped > 0 ? <li>{state.skipped} skipped as duplicates.</li> : null}
            {state.failed > 0 ? (
              <li className="text-bad">{state.failed} could not be read.</li>
            ) : null}
          </ul>

          <p className="text-[13px] leading-relaxed text-ink-muted">
            Nothing was drafted and nothing was sent. Imported people are
            marked as contacted today, so the cold-lead sweep leaves them
            alone until a fortnight of actual silence.
          </p>

          <div className="flex flex-wrap gap-2">
            <Link href="/contacts" className={BUTTON}>
              See the contacts
            </Link>
            <form action={action}>
              <input type="hidden" name="intent" value="restart" />
              <button type="submit" className={BUTTON_QUIET}>
                Import another file
              </button>
            </form>
          </div>
        </div>
      </Panel>
    );
  }

  if (state.step === "preview") {
    const { counts, outcomes, headers, mapping } = state.analysis;
    const matched = Object.entries(mapping)
      .map(([field, index]) => `${field} ← ${headers[index as number] ?? "?"}`)
      .join(", ");

    return (
      <>
        <Panel
          title="What this will do"
          description="Nothing has been written yet."
        >
          <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
            {[
              ["Add", counts.create],
              ["Update", counts.update],
              ["Skip", counts.skip],
              ["Cannot read", counts.error],
            ].map(([label, value]) => (
              <div key={String(label)} className="bg-paper px-5 py-4">
                <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-ink-muted">
                  {label}
                </p>
                <p
                  className={`mt-1 text-[22px] font-semibold tracking-tight ${
                    label === "Cannot read" && Number(value) > 0 ? "text-bad" : "text-ink"
                  }`}
                >
                  {value}
                </p>
              </div>
            ))}
          </div>

          <p className="border-t border-line px-5 py-3 text-[12px] text-ink-muted">
            Columns read: {matched || "none"}.
          </p>
        </Panel>

        <Panel className="mt-5" title="Row by row">
          {outcomes.length === 0 ? (
            <Empty>Nothing in that file.</Empty>
          ) : (
            <ul>
              {outcomes.slice(0, 200).map((outcome) => (
                <li
                  key={outcome.line}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-2.5 last:border-b-0"
                >
                  <span className="w-10 shrink-0 text-[12px] tabular-nums text-ink-muted">
                    {outcome.line}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[14px] text-ink">
                    {outcome.name}
                  </span>
                  <span className="text-[12px] text-ink-muted">{outcome.detail}</span>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-medium capitalize ${ACTION_STYLES[outcome.action]}`}
                  >
                    {outcome.action}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {outcomes.length > 200 ? (
            <p className="border-t border-line px-5 py-3 text-[12px] text-ink-muted">
              Showing the first 200 of {outcomes.length}. All of them will be
              imported.
            </p>
          ) : null}
        </Panel>

        <div className="mt-5 flex flex-wrap gap-2">
          <form action={action}>
            <input type="hidden" name="intent" value="apply" />
            <button type="submit" disabled={pending} className={BUTTON_ACCENT}>
              {pending
                ? "Importing…"
                : `Import ${counts.create + counts.update} ${counts.create + counts.update === 1 ? "contact" : "contacts"}`}
            </button>
          </form>
          <form action={action}>
            <input type="hidden" name="intent" value="restart" />
            <button type="submit" disabled={pending} className={BUTTON_QUIET}>
              Start again
            </button>
          </form>
        </div>
      </>
    );
  }

  return (
    <Panel title="Paste the file">
      <form action={action} className="space-y-4 px-5 py-5">
        <input type="hidden" name="intent" value="preview" />

        <label className="block">
          <span className="text-[13px] font-medium text-ink">
            Open the spreadsheet, save it as CSV, and paste the whole thing here
          </span>
          <textarea
            name="csv"
            rows={10}
            required
            placeholder={"Name,Email,Phone,Stage,Value,Notes\nJo Bloggs,jo@example.com,07700900000,won,450,Regular"}
            className={`${INPUT} mt-1.5 font-mono text-[13px]`}
          />
        </label>

        {state.error ? (
          <p role="alert" className="text-[13px] text-bad">
            {state.error}
          </p>
        ) : null}

        <button type="submit" disabled={pending} className={BUTTON}>
          {pending ? "Reading…" : "See what it will do"}
        </button>

        <p className="text-[12px] leading-relaxed text-ink-muted">
          The first row should be the column names. Name is the only one
          required, plus an email address or a phone number. Anything it does
          not recognise is left alone.
        </p>
      </form>
    </Panel>
  );
}
