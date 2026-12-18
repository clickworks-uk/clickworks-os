import { requireTenant } from "@/lib/auth/guards";
import { listAutomations, listRuns } from "@/lib/queries";
import { PageHeader } from "@/components/PageHeader";
import { Panel, Empty, Badge, BUTTON_QUIET } from "@/components/ui";
import { AUTOMATIONS } from "@/lib/automations/templates";
import { AUTOMATION_LABELS, relative } from "@/lib/format";
import { channelIsLive } from "@/lib/automations/engine";
import { recentSweeps } from "@/lib/sweeps";
import { toggleAutomation, setChannel } from "./actions";

/*
  The nine workflows, each a switch and a channel, with the log underneath.

  Every one of them drafts. None of them sends. That sentence is on the
  page because it is the thing an owner most needs to believe before they
  will leave any of these switched on.
*/
export default async function AutomationsPage() {
  const { tenantId } = await requireTenant();
  const [configured, runs, sweeps] = await Promise.all([
    listAutomations(tenantId),
    listRuns(tenantId, 40),
    recentSweeps(5),
  ]);

  const byKey = new Map(configured.map((row) => [row.key, row]));

  return (
    <>
      <PageHeader
        title="Automations"
        description="Nine workflows. Every one drafts; none of them sends."
      />

      {/*
        Three of the nine fire on a timer rather than on something a person
        does, so whether the timer is running is a thing worth being able
        to see. A sweep that finds nothing writes no automation runs, which
        is why the invocation itself is recorded.
      */}
      <Panel
        title="Scheduled sweeps"
        description="Reminders, cold leads, invoice chasing and the Monday report."
      >
        {sweeps.length === 0 ? (
          <Empty>
            The sweep has never run on this deployment. It is scheduled daily
            at 07:00 UTC.
          </Empty>
        ) : (
          <ul>
            {sweeps.map((sweep) => (
              <li
                key={sweep.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-ink">
                    {sweep.source === "schedule" ? "Scheduler" : "Run by hand"}
                    {sweep.includedWeekly ? " · included the weekly report" : ""}
                  </p>
                  <p className="mt-0.5 text-[12px] text-ink-muted">
                    {sweep.error
                      ? sweep.error
                      : `${sweep.drafted} drafted, ${sweep.skipped} skipped, across ${sweep.tenantsSwept} ${sweep.tenantsSwept === 1 ? "business" : "businesses"}.`}
                  </p>
                </div>
                <span className="text-[12px] text-ink-muted">
                  {relative(sweep.createdAt)}
                </span>
                <Badge status={sweep.error ? "failed" : "sent"} label={sweep.error ? "failed" : "ran"} />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel className="mt-5" title="Workflows">
        <ul>
          {AUTOMATIONS.map((spec) => {
            const config = byKey.get(spec.key);
            const enabled = config?.enabled ?? false;
            const channel = config?.channel ?? spec.channel;
            const live = channelIsLive(channel);

            return (
              <li
                key={spec.key}
                className="flex flex-wrap items-start gap-x-4 gap-y-3 border-b border-line px-5 py-4 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h3 className="font-retro text-[15px] tracking-tight text-ink">
                      {spec.label}
                    </h3>
                    {!live ? (
                      <span className="rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-semibold text-warn">
                        Mocked channel
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
                    {spec.what}
                  </p>
                  <p className="mt-0.5 text-[12px] text-ink-muted">{spec.when}</p>
                </div>

                <form action={setChannel} className="flex items-center gap-2">
                  <input type="hidden" name="key" value={spec.key} />
                  <label className="sr-only" htmlFor={`channel-${spec.key}`}>
                    Channel for {spec.label}
                  </label>
                  <select
                    id={`channel-${spec.key}`}
                    name="channel"
                    defaultValue={channel}
                    className="rounded-lg border border-line bg-paper px-2.5 py-1.5 text-[13px] text-ink"
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="sms">SMS</option>
                    <option value="email">Email</option>
                  </select>
                  <button type="submit" className={BUTTON_QUIET}>
                    Save
                  </button>
                </form>

                {/*
                  A submit button rather than a checkbox that posts on change:
                  switching off an automation is a decision, and a stray tap
                  on a phone should not silently make it.
                */}
                <form action={toggleAutomation}>
                  <input type="hidden" name="key" value={spec.key} />
                  <input type="hidden" name="enabled" value={enabled ? "off" : "on"} />
                  <button
                    type="submit"
                    aria-pressed={enabled}
                    className={
                      enabled
                        ? "inline-flex items-center justify-center rounded-full bg-ink px-4 py-1.5 text-[13px] font-semibold text-white"
                        : BUTTON_QUIET
                    }
                  >
                    {enabled ? "On" : "Off"}
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel
        className="mt-5"
        title="Recent runs"
        description="Including the ones that decided to do nothing."
      >
        {runs.length === 0 ? (
          <Empty>Nothing has run yet.</Empty>
        ) : (
          <ul>
            {runs.map((run) => (
              <li
                key={run.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-ink">
                    {AUTOMATION_LABELS[run.key] ?? run.key}
                    {run.contactName ? (
                      <span className="font-normal text-ink-muted"> · {run.contactName}</span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-[12px] text-ink-muted">{run.detail}</p>
                </div>
                <span className="text-[12px] text-ink-muted">{relative(run.createdAt)}</span>
                <Badge status={run.status} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
