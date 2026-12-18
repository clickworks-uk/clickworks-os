import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/lib/auth/config";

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
  if (req.auth?.user) return NextResponse.next();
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
