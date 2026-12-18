/*
  Working out which business a request is for, from its hostname.

  `acme.clickworks-os.com` is Acme. `clickworks-os.com`, `www`, the
  preview URLs and localhost belong to nobody in particular, and on those
  the signed-in session decides as it always has.

  The security of this is not the lookup, it is what happens when the
  hostname and the session disagree — see requireTenant in
  lib/auth/guards.ts. A cookie set on `.clickworks-os.com` is sent to
  every subdomain by the browser, so without that check a person signed
  in to one business would carry their session onto another business's
  hostname. Nothing would leak, because every query is still scoped to
  the session's own tenant, but they would be looking at their own data
  under somebody else's name, which is its own kind of wrong.
*/

/** Hostnames that are the product rather than a tenant. */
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

/**
 * The tenant slug in a hostname, or null when there is not one.
 *
 * Deliberately conservative: it only reads a subdomain when the host ends
 * in the configured root domain. A preview deployment, a vercel.app URL
 * or localhost therefore resolves to null rather than to a tenant called
 * "clickworks-os-git-main-whatever".
 */
export function tenantSlugFromHost(host: string | null): string | null {
  const root = process.env.TENANT_ROOT_DOMAIN;
  if (!host || !root) return null;

  // Strip the port, and any trailing dot on a fully qualified name.
  const clean = host.split(":")[0].toLowerCase().replace(/\.$/, "");
  const rootClean = root.split(":")[0].toLowerCase();

  if (clean === rootClean) return null;
  if (!clean.endsWith(`.${rootClean}`)) return null;

  const prefix = clean.slice(0, -(rootClean.length + 1));

  // Only a single label. "a.b.example.com" is not tenant "a.b".
  if (!prefix || prefix.includes(".")) return null;
  if (RESERVED.has(prefix)) return null;
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(prefix)) return null;

  return prefix;
}

/** The header the middleware uses to pass the resolved slug inward. */
export const TENANT_HEADER = "x-clickworks-tenant";
