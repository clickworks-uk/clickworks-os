"use client";

import { useActionState } from "react";
import { approve, reject, type OutboxResult } from "./actions";
import { BUTTON_ACCENT, BUTTON_QUIET } from "@/components/ui";

const empty: OutboxResult = {};

/**
 * Approve or discard, side by side.
 *
 * Two forms rather than one with two buttons, so each keeps its own
 * pending state and its own message — pressing Approve must not make
 * Discard look like it is working.
 */
export function MessageActions({ messageId }: { messageId: string }) {
  const [approved, approveAction, approving] = useActionState(approve, empty);
  const [rejected, rejectAction, rejecting] = useActionState(reject, empty);
  const result = approved.ok || approved.error ? approved : rejected;

  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        <form action={approveAction}>
          <input type="hidden" name="messageId" value={messageId} />
          <button type="submit" disabled={approving || rejecting} className={BUTTON_ACCENT}>
            {approving ? "Sending…" : "Approve and send"}
          </button>
        </form>

        <form action={rejectAction}>
          <input type="hidden" name="messageId" value={messageId} />
          <button type="submit" disabled={approving || rejecting} className={BUTTON_QUIET}>
            {rejecting ? "Discarding…" : "Discard"}
          </button>
        </form>
      </div>

      {result.error ? (
        <p role="alert" className="mt-2 text-[13px] text-bad">
          {result.error}
        </p>
      ) : null}
      {result.ok ? (
        <p role="status" className="mt-2 text-[13px] text-ok">
          {result.ok}
        </p>
      ) : null}
    </div>
  );
}
