import Link from "next/link";
import { requireTenant } from "@/lib/auth/guards";
import { listBookings, listContacts } from "@/lib/queries";
import { PageHeader } from "@/components/PageHeader";
import { Panel, Empty, Badge, INPUT, BUTTON, BUTTON_QUIET } from "@/components/ui";
import { dateAndTime, timeOnly } from "@/lib/format";
import { createBooking, reschedule, setBookingStatus } from "./actions";

/*
  The diary, grouped by day.

  A week grid looks more like a calendar but reads worse on a phone, and a
  garage owner checking tomorrow between jobs is on a phone. Days in order,
  with today and tomorrow named, is the same information in less space.
*/
export default async function BookingsPage() {
  const { tenantId } = await requireTenant();
  const [rows, people] = await Promise.all([
    listBookings(tenantId),
    listContacts(tenantId),
  ]);

  const now = new Date();
  const upcoming = rows.filter(
    (b) => b.startsAt >= now && b.status !== "cancelled",
  );
  const past = rows
    .filter((b) => b.startsAt < now || b.status === "cancelled")
    .reverse();

  const byDay = new Map<string, typeof upcoming>();
  for (const booking of upcoming) {
    const key = dayKey(booking.startsAt);
    byDay.set(key, [...(byDay.get(key) ?? []), booking]);
  }

  return (
    <>
      <PageHeader
        title="Bookings"
        description={`${upcoming.length} ahead of you.`}
      />

      <Panel title="Book someone in">
        <form action={createBooking} className="flex flex-wrap gap-3 px-5 py-4">
          <label className="min-w-[180px] flex-[2]">
            <span className="sr-only">What the job is</span>
            <input name="subject" required placeholder="What the job is" className={INPUT} />
          </label>
          <label className="min-w-[180px] flex-1">
            <span className="sr-only">Who it is for</span>
            <select name="contactId" className={INPUT} defaultValue="">
              <option value="">Nobody in particular</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-[200px] flex-1">
            <span className="sr-only">When</span>
            <input name="startsAt" type="datetime-local" required className={INPUT} />
          </label>
          <button type="submit" className={BUTTON}>
            Book
          </button>
        </form>
        <p className="border-t border-line px-5 py-3 text-[12px] leading-relaxed text-ink-muted">
          Booking someone in drafts a confirmation. It waits in the Outbox
          until you approve it.
        </p>
      </Panel>

      <Panel className="mt-5" title="Coming up">
        {upcoming.length === 0 ? (
          <Empty>Nothing in the diary.</Empty>
        ) : (
          [...byDay.entries()].map(([day, items]) => (
            <div key={day}>
              <h3 className="border-b border-line bg-paper-soft px-5 py-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                {day}
              </h3>
              <ul>
                {items.map((booking) => (
                  <li
                    key={booking.id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-5 py-3.5 last:border-b-0"
                  >
                    <span className="w-14 shrink-0 text-[14px] font-semibold tabular-nums text-ink">
                      {timeOnly(booking.startsAt)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-ink">{booking.subject}</p>
                      {booking.contactId && booking.contactName ? (
                        <Link
                          href={`/contacts/${booking.contactId}`}
                          className="mt-0.5 block text-[12px] text-ink-muted hover:text-ink hover:underline"
                        >
                          {booking.contactName}
                        </Link>
                      ) : null}
                    </div>
                    <Badge status={booking.status} />

                    <form action={reschedule} className="flex items-center gap-2">
                      <input type="hidden" name="bookingId" value={booking.id} />
                      <label className="sr-only" htmlFor={`move-${booking.id}`}>
                        Move {booking.subject}
                      </label>
                      <input
                        id={`move-${booking.id}`}
                        name="startsAt"
                        type="datetime-local"
                        className="rounded-lg border border-line bg-paper px-2.5 py-1.5 text-[13px] text-ink"
                      />
                      <button type="submit" className={BUTTON_QUIET}>
                        Move
                      </button>
                    </form>

                    {booking.status !== "completed" ? (
                      <form action={setBookingStatus}>
                        <input type="hidden" name="bookingId" value={booking.id} />
                        <input type="hidden" name="status" value="completed" />
                        <button type="submit" className={BUTTON_QUIET}>
                          Done
                        </button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </Panel>

      <Panel className="mt-5" title="Been and gone">
        {past.length === 0 ? (
          <Empty>Nothing yet.</Empty>
        ) : (
          <ul>
            {past.slice(0, 20).map((booking) => (
              <li
                key={booking.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] text-ink">{booking.subject}</p>
                  <p className="mt-0.5 text-[12px] text-ink-muted">
                    {booking.contactName ? `${booking.contactName} · ` : ""}
                    {dateAndTime(booking.startsAt)}
                  </p>
                </div>
                <Badge status={booking.status} />
                {booking.status !== "completed" && booking.status !== "cancelled" ? (
                  <form action={setBookingStatus}>
                    <input type="hidden" name="bookingId" value={booking.id} />
                    <input type="hidden" name="status" value="completed" />
                    <button type="submit" className={BUTTON_QUIET}>
                      Mark done
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

/** "Today", "Tomorrow", then the date. */
function dayKey(value: Date): string {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/London",
  });
  const day = (d: Date) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London" }).format(d);

  const today = new Date();
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
  if (day(value) === day(today)) return "Today";
  if (day(value) === day(tomorrow)) return "Tomorrow";
  return fmt.format(value);
}
