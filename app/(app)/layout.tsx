import { redirect } from "next/navigation";
import { eq, and } from "drizzle-orm";
import { requireTenant } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { tenants, outbox } from "@/lib/db/schema";
import { Sidebar } from "@/components/Sidebar";
import { NAV } from "@/lib/nav";
import { signOutAction } from "./actions";

/**
 * Everything behind the login lives in here. The rail is rendered once,
 * from the signed-in tenant — not from anything the browser sent.
 */
export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { session, tenantId } = await requireTenant();

  // A Clickworks person has no client dashboard of their own to be on.
  if (session.user.role === "agency") redirect("/agency");

  const [tenant] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);

  // The rail shows how many drafts are waiting, because an approval queue
  // nobody can see is an approval queue nobody works.
  const waiting = await db
    .select({ id: outbox.id })
    .from(outbox)
    .where(and(eq(outbox.tenantId, tenantId), eq(outbox.status, "draft")));

  return (
    <div className="flex min-h-screen lg:flex-row">
      <Sidebar
        groups={NAV}
        business={tenant?.name ?? "Your business"}
        isDemo={tenant?.plan === "demo"}
        email={session.user.email ?? ""}
        name={session.user.name ?? session.user.email ?? ""}
        pendingApprovals={waiting.length}
        signOut={signOutAction}
      />

      {/*
        min-w-0 matters: without it a wide table stretches this column and
        pushes the rail off the screen instead of scrolling.
      */}
      <main id="main" className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-8 lg:py-10">
          {children}
        </div>
      </main>
    </div>
  );
}
