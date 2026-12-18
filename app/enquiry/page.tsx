import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { EnquiryForm } from "./EnquiryForm";
import { tenantSlugFromHost } from "@/lib/tenant-host";

export const metadata: Metadata = {
  title: "Enquiry",
  robots: { index: false, follow: false },
};

/**
 * The public lead-capture page, one per business:
 * `/enquiry?for=demo-garage`.
 *
 * It is outside the app shell and outside the session, because the people
 * filling it in do not have accounts. Submitting creates a contact and asks
 * the engine for a follow-up, which still waits for a human.
 */
export default async function PublicEnquiryPage({
  searchParams,
}: {
  searchParams: Promise<{ for?: string }>;
}) {
  /*
    On acme.clickworks-os.com this is Acme's form with no query string.
    The parameter still works, for an apex or preview URL where the
    hostname says nothing — and for anyone who has already shared a link.
  */
  const { for: query } = await searchParams;
  const slug = tenantSlugFromHost((await headers()).get("host")) ?? query;
  if (!slug) notFound();

  const [tenant] = await db
    .select({ name: tenants.name, slug: tenants.slug, plan: tenants.plan })
    .from(tenants)
    .where(eq(tenants.slug, slug))
    .limit(1);
  if (!tenant) notFound();

  return (
    <main id="main" className="flex min-h-screen items-center justify-center px-5 py-14">
      <div className="w-full max-w-[480px]">
        {tenant.plan === "demo" ? (
          <p className="mb-4 rounded-full bg-warn-soft px-4 py-1.5 text-center text-[12px] font-semibold text-warn">
            Demo business — nothing here is real
          </p>
        ) : null}

        <h1 className="font-retro text-[30px] tracking-tight text-ink">
          {tenant.name}
        </h1>
        <p className="mt-1 text-[14px] text-ink-muted">
          Tell us what you need and we will come straight back to you.
        </p>

        <div className="mt-6 rounded-2xl border border-line bg-paper p-6 shadow-soft">
          <EnquiryForm tenant={tenant.slug} />
        </div>
      </div>
    </main>
  );
}
