import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { sweepAll, isMonday } from "@/lib/sweeps";

/*
  What the scheduler calls.

  Scheduled by the `crons` entry in vercel.json, at 07:00 UTC.

  A `schedules` entry would be the newer mechanism and would take a
  timezone, but it did not register on this account and nothing in the
  API could confirm that it had, so this uses the one that can be checked.
  The cost is that cron schedules are UTC: this fires at 7am through the
  winter and 8am through British Summer Time. For a daily sweep that is
  immaterial, and the sweep is idempotent anyway — the hour it runs
  changes nothing about what it does.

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

  /*
    Vercel's scheduler sends the secret as a bearer token; a person
    testing by hand sends the header. Recording which it was is what makes
    "the scheduler fired this morning" a checkable claim rather than an
    assumption.
  */
  const source = request.headers.get("authorization") ? "schedule" : "manual";

  try {
    const results = await sweepAll(forceWeekly || isMonday(), source);
    const drafted = results.reduce((sum, row) => sum + row.drafted, 0);
    const skipped = results.reduce((sum, row) => sum + row.skipped, 0);

    return NextResponse.json({ ok: true, drafted, skipped, results });
  } catch (error) {
    // The detail goes to the server log, not to whoever called the URL.
    console.error("Sweep failed", error);
    return NextResponse.json({ error: "The sweep failed." }, { status: 500 });
  }
}
