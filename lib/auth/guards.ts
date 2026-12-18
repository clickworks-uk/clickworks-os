import { redirect } from "next/navigation";
import type { Session } from "next-auth";
import { auth } from "@/auth";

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
 * query in the app takes this id — never one from a form or a URL.
 */
export async function requireTenant(): Promise<{
  session: Session;
  tenantId: string;
  userId: string;
}> {
  const session = await requireUser();
  const tenantId = session.user.tenantId;
  if (!tenantId) redirect("/login");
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
