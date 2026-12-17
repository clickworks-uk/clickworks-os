import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { createLead, leadInput } from "@/lib/leads";

/*
  The inbound webhook: a form on the client's own site, a phone system, a
  Zap — anything that can POST JSON.

  It is the one route in the app with no session, so it carries its own
  shared secret per request. Without `LEAD_WEBHOOK_SECRET` set it refuses
  everything rather than defaulting to open.

  POST /api/webhooks/lead
  Headers: x-clickworks-secret: <secret>
  Body: { "tenant": "demo-garage", "name": "...", "phone": "...", ... }
*/

function secretMatches(provided: string | null): boolean {
  const expected = process.env.LEAD_WEBHOOK_SECRET;
  if (!expected || !provided) return false;

  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  // Constant time, so the comparison cannot be used to guess the secret.
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!secretMatches(request.headers.get("x-clickworks-secret"))) {
    // Deliberately terse: an unauthenticated caller learns nothing.
    return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Expected JSON." }, { status: 400 });
  }

  const body = payload as Record<string, unknown>;
  const slug = typeof body.tenant === "string" ? body.tenant : "";
  if (!slug) {
    return NextResponse.json({ error: "Missing tenant." }, { status: 400 });
  }

  const [tenant] = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.slug, slug))
    .limit(1);
  if (!tenant) {
    return NextResponse.json({ error: "Unknown tenant." }, { status: 404 });
  }

  const parsed = leadInput.safeParse({
    name: body.name,
    email: body.email,
    phone: body.phone,
    message: body.message,
    source: body.source,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid lead." }, { status: 422 });
  }

  const result = await createLead(tenant.id, parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 422 });
  }

  return NextResponse.json({
    ok: true,
    contactId: result.contactId,
    followUp: result.followUp,
  });
}
