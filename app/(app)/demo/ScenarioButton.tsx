"use client";

import { useActionState } from "react";
import { playScenario, type ScenarioState } from "./actions";
import { BUTTON_ACCENT } from "@/components/ui";

const empty: ScenarioState = {};

export function ScenarioButton() {
  const [state, action, running] = useActionState(playScenario, empty);

  return (
    <div className="px-5 py-4">
      <form action={action}>
        <button type="submit" disabled={running} className={BUTTON_ACCENT}>
          {running ? "Playing…" : "Run the demo scenario"}
        </button>
      </form>

      {state.error ? (
        <p role="alert" className="mt-3 text-[13px] text-bad">
          {state.error}
        </p>
      ) : null}

      {state.steps?.length ? (
        <ol className="mt-4 space-y-1.5">
          {state.steps.map((step, index) => (
            <li
              key={`${step.at}-${index}`}
              className="flex gap-3 text-[13px] leading-relaxed"
            >
              <span className="shrink-0 tabular-nums text-ink-muted">{step.at}</span>
              <span className="text-ink">{step.what}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
