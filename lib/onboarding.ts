import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { automations, templates, tenants, users } from "@/lib/db/schema";
import { hashPassword } from "@/lib/auth/password";
import { AUTOMATIONS } from "@/lib/automations/templates";

/*
  Creating a client.

  Deliberately not in lib/agency.ts. That file is read-only by
  construction and the isolation test asserts it, because the guard that
  stops a Clickworks person editing a client's data should be the absence
  of code to do it with. Creating a business that does not exist yet is a
  different act from reaching into one that does, so it lives here with
  its own guard.

  What it does not do, on purpose: switch anything on. A new client starts
  with all nine workflows off and every channel mocked, so their first
  week is the owner reading drafts that are exactly right before anything
  can reach a customer. Going live is a separate, deliberate step.
*/

export type NewClient = {
  business: string;
  ownerName: string;
  ownerEmail: string;
  phone?: string;
  website?: string;
  hours?: string;
};

export type OnboardResult =
  | {
      ok: true;
      tenantId: string;
      slug: string;
      /** Shown once, never stored, never logged. */
      password: string;
    }
  | { ok: false; error: string };

/** A URL-safe slug, with a numeric suffix if that one is taken. */
async function uniqueSlug(business: string): Promise<string | null> {
  const base =
    business
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "client";

  for (let attempt = 0; attempt < 20; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const [taken] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, slug))
      .limit(1);
    if (!taken) return slug;
  }
  return null;
}

/*
  Reserved subdomains. A client slugged "www" or "api" would be
  unreachable once subdomain routing is switched on, and worse, would
  look like it worked until the day the domain went live.
*/
const RESERVED = new Set([
  "www",
  "app",
  "api",
  "admin",
  "agency",
  "demo",
  "staging",
  "preview",
  "mail",
  "clickworks",
]);

export async function createClient(input: NewClient): Promise<OnboardResult> {
  const business = input.business.trim();
  const ownerName = input.ownerName.trim();
  const ownerEmail = input.ownerEmail.trim().toLowerCase();

  if (!business) return { ok: false, error: "The business needs a name." };
  if (!ownerName) return { ok: false, error: "The owner needs a name." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ownerEmail)) {
    return { ok: false, error: "That does not look like an email address." };
  }

  const [taken] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, ownerEmail))
    .limit(1);
  if (taken) {
    return { ok: false, error: `${ownerEmail} already has an account. Nothing was changed.` };
  }

  const slug = await uniqueSlug(business);
  if (!slug) return { ok: false, error: "Could not find a free address for that name." };
  if (RESERVED.has(slug)) {
    return {
      ok: false,
      error: `"${slug}" is a reserved address. Give the business a fuller name.`,
    };
  }

  // Twelve random bytes, base64url: 96 bits, past brute-forcing.
  const password = randomBytes(12).toString("base64url");
  const passwordHash = await hashPassword(password);

  const tenantId = await db.transaction(async (tx) => {
    const [tenant] = await tx
      .insert(tenants)
      .values({
        name: business,
        slug,
        // Live, not demo: this one's data is real and must never be
        // badged as a demonstration.
        plan: "live",
        timezone: "Europe/London",
        contactEmail: ownerEmail,
        contactPhone: input.phone?.trim() || null,
        websiteUrl: input.website?.trim() || null,
        openingHours: input.hours?.trim() || null,
      })
      .returning();

    await tx.insert(users).values({
      tenantId: tenant.id,
      email: ownerEmail,
      name: ownerName,
      passwordHash,
      role: "owner",
    });

    for (const spec of AUTOMATIONS) {
      await tx.insert(automations).values({
        tenantId: tenant.id,
        key: spec.key,
        // Off to begin with, every one of them.
        enabled: false,
        channel: spec.channel,
        delayMinutes: spec.delayMinutes,
      });

      await tx.insert(templates).values({
        tenantId: tenant.id,
        key: spec.key,
        subject: spec.subject ?? null,
        body: spec.body,
      });
    }

    return tenant.id;
  });

  return { ok: true, tenantId, slug, password };
}
