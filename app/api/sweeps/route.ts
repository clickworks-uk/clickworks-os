import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { sweepAll, isMonday } from "@/lib/sweeps";

/*
  What the scheduler calls.

  Scheduled by the `daily-sweep` entry in vercel.json — a Vercel Schedule
  rather than a legacy Cron Job, which is what new scheduled work uses, and
  which takes a timezone: 07:40 Europe/London stays 07:40 through the
  clock change rather than drifting an hour every spring.

  Like the lead webhook, this runs with no session, so it carries its own
  shared secret. Vercel sends its schedules with an Authorization header
  built from CRON_SECRET; a human testing by hand can send the same value
  as x-clickworks-secret instead. Without the secret set the route refuses
  everything rather than defaulting to open.

  Everything it does is drafting. A scheduler that could send would be a
  scheduler that could send the wrong thing at 3am to a thousand people.
*/

export const maxDuration = 300;

function authorised(request: NextRequest): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;

  const header =
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
    request.headers.get("x-clickworks-secret") ??
    "";

  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  if (!authorised(request)) {
    return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  }

  /*
    `weekly=1` forces the Monday report on any day, which is how it gets
    tested without waiting for a Monday. Otherwise the calendar decides.
  */
  const forceWeekly = request.nextUrl.searchParams.get("weekly") === "1";

  try {
    const results = await sweepAll(forceWeekly || isMonday());
    const drafted = results.reduce((sum, row) => sum + row.drafted, 0);
    const skipped = results.reduce((sum, row) => sum + row.skipped, 0);

    return NextResponse.json({ ok: true, drafted, skipped, results });
  } catch (error) {
    // The detail goes to the server log, not to whoever called the URL.
    console.error("Sweep failed", error);
    return NextResponse.json({ error: "The sweep failed." }, { status: 500 });
  }
}
