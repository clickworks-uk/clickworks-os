import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Wordmark } from "@/components/Wordmark";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "Sign in - ClickWorks OS",
  robots: { index: false, follow: false },
};

export default async function LoginPage() {
  const session = await auth();
  if (session?.user) redirect("/");

  return (
    <main
      id="main"
      className="flex min-h-screen flex-col items-center justify-center px-5 py-14"
    >
      <div className="w-full max-w-[420px]">
        {/*
          The heading is there, just not drawn: a screen reader announces a
          page by its h1, and landing on one with none is landing nowhere.
        */}
        <h1 className="sr-only">Sign in to ClickWorks OS</h1>

        <div className="text-center">
          <span className="inline-block text-[34px] leading-none">
            <Wordmark alt="" priority sizes="220px" />
          </span>
          <p className="mt-2 font-retro text-[15px] tracking-tight text-ink-muted">
            OS
          </p>
        </div>

        <div className="mt-8 rounded-2xl border border-line bg-paper p-6 shadow-soft sm:p-7">
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
