import type { NextAuthConfig } from "next-auth";

/*
  The half of the Auth.js config that must run anywhere, edge middleware
  included. It names no database and no bcrypt, because neither works there.
*/
export const authConfig = {
  session: {
    strategy: "jwt",
    // A working day. This holds a business's whole customer list; it should
    // not keep you signed in for a month.
    maxAge: 8 * 60 * 60,
  },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    /*
      The tenant id rides in the token and is set once, at sign-in, from the
      database row — never from anything the browser sent. Every query reads
      it from here, which is what makes the tenant boundary hold.
    */
    jwt({ token, user }) {
      if (user) {
        token.tenantId = user.tenantId;
        token.role = user.role;
        token.name = user.name;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.sub ?? "";
      session.user.tenantId = token.tenantId;
      session.user.role = token.role;
      return session;
    },
  },
  providers: [],
} satisfies NextAuthConfig;
