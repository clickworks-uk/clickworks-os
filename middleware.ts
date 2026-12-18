import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/lib/auth/config";
import { TENANT_HEADER, tenantSlugFromHost } from "@/lib/tenant-host";

/*
  A first pass, not the guard that matters — that is lib/auth/guards.ts,
  inside the pages and actions themselves. This only keeps signed-out
  visitors from rendering the app shell.

  Everything is private except the login screen, the Auth.js endpoints and
  the public lead-capture form and webhook, which have to be reachable by
  people and systems with no account.
*/
const { auth } = NextAuth(authConfig);

export default auth((req) => {
  /*
    The hostname's tenant travels inward as a header, so pages and server
    actions read it from the request rather than re-parsing Host and
    disagreeing with the middleware about what it meant.

    Set on every response, including the redirect to /login, and always
    overwritten — a client cannot forge it, because whatever they sent
    under this name is replaced here.
  */
  const slug = tenantSlugFromHost(req.headers.get("host"));

  const headers = new Headers(req.headers);
  headers.delete(TENANT_HEADER);
  if (slug) headers.set(TENANT_HEADER, slug);

  if (req.auth?.user) return NextResponse.next({ request: { headers } });
  return NextResponse.redirect(new URL("/login", req.nextUrl.origin));
});

export const config = {
  matcher: [
    /*
      Everything except: Next's own assets, the login screen, Auth.js, the
      public enquiry form and the inbound webhook.
    */
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|login|api/auth|api/webhooks|api/sweeps|enquiry|clickworks-).*)",
  ],
};
