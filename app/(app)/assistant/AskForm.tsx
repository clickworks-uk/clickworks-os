"use client";

import { useActionState, useRef, useEffect } from "react";
import { askAssistant, type AskState } from "./actions";
import { INPUT, BUTTON_ACCENT } from "@/components/ui";

const empty: AskState = {};

const SUGGESTIONS = [
  "What needs my attention today?",
  "Which leads have gone cold?",
  "Draft a reply to the newest enquiry",
  "What is overdue?",
];

export function AskForm({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState(askAssistant, empty);
  const field = useRef<HTMLInputElement>(null);

  // Clear the box once the answer is in, so the next question starts empty.
  useEffect(() => {
    if (!pending && field.current) field.current.value = "";
  }, [pending]);

  return (
    <div className="space-y-3">
      <form action={action} className="flex flex-wrap gap-2">
        <label className="min-w-[220px] flex-1">
          <span className="sr-only">Ask the assistant</span>
          <input
            ref={field}
            name="question"
            required
            disabled={!enabled}
            placeholder={
              enabled ? "Ask about the business" : "Not switched on yet"
            }
            className={`${INPUT} disabled:opacity-60`}
          />
        </label>
        <button type="submit" disabled={pending || !enabled} className={BUTTON_ACCENT}>
          {pending ? "Thinking…" : "Ask"}
        </button>
      </form>

      {enabled ? (
        <ul className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((suggestion) => (
            <li key={suggestion}>
              <button
                type="button"
                onClick={() => {
                  if (field.current) {
                    field.current.value = suggestion;
                    field.current.focus();
                  }
                }}
                className="rounded-full border border-line px-3 py-1 text-[12px] text-ink-muted transition-colors hover:bg-paper-soft hover:text-ink"
              >
                {suggestion}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {state.error ? (
        <p role="alert" className="text-[13px] text-bad">
          {state.error}
        </p>
      ) : null}
      {state.drafted ? (
        <p role="status" className="text-[13px] text-ok">
          {state.drafted} {state.drafted === 1 ? "message" : "messages"} drafted
          — waiting for you in the Outbox.
        </p>
      ) : null}
    </div>
  );
}
