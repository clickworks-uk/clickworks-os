import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import type { Session } from "next-auth";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { TENANT_HEADER } from "@/lib/tenant-host";

export type { Session };

/*
  Where access is actually decided.

  Every page and every server action calls one of these before it reads or
  writes anything. The middleware does a cheaper version of the same check,
  but middleware only sees the routes its matcher covers, and a server action
  is a public HTTP endpoint with a hard-to-guess name rather than a private
  function. So the check belongs here, next to the data.
*/

export async function requireUser(): Promise<Session> {
  const session = await auth();
  if (!session?.user) redirect("/login");
  return session;
}

/**
 * The signed-in user together with the one tenant they may touch. Every
 * query in the app takes this id — never one from a form, a URL or a
 * hostname.
 *
 * On a tenant hostname the two must agree. A cookie set on
 * `.clickworks-os.com` is sent to every subdomain, so without this a
 * person signed in to one business would carry that session onto
 * another's hostname. No data would leak — every query is still scoped
 * to the session's own tenant — but they would be reading their own
 * figures under somebody else's name, and acting on them.
 *
 * Off a tenant hostname (the apex, a preview URL, localhost) there is
 * nothing to disagree with and the session decides, as before.
 */
export async function requireTenant(): Promise<{
  session: Session;
  tenantId: string;
  userId: string;
}> {
  const session = await requireUser();
  const tenantId = session.user.tenantId;
  if (!tenantId) redirect("/login");

  const slug = (await headers()).get(TENANT_HEADER);
  if (slug) {
    const [host] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, slug))
      .limit(1);

    // An unknown subdomain is not a reason to show somebody else's data.
    if (!host || host.id !== tenantId) redirect("/login?wrong-host=1");
  }

  return { session, tenantId, userId: session.user.id };
}

/**
 * A Clickworks person, who may read across every tenant.
 *
 * Deliberately separate from requireTenant: an agency session has a
 * tenantId like anyone else — the agency's own row — and must never have
 * it mistaken for a client's. Nothing in /agency writes to a client's
 * data, so there is no requireAgencyWrite to go with this.
 */
export async function requireAgency(): Promise<Session> {
  const session = await requireUser();
  if (session.user.role !== "agency") redirect("/");
  return session;
}

/** Owner-only actions: billing, deleting things, changing integrations. */
export async function requireOwner(): Promise<{
  session: Session;
  tenantId: string;
  userId: string;
}> {
  const context = await requireTenant();
  if (context.session.user.role !== "owner") redirect("/");
  return context;
}
