import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Wordmark } from "@/components/Wordmark";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "Sign in - ClickWorks OS",
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ "wrong-host"?: string }>;
}) {
  const session = await auth();
  if (session?.user) redirect("/");

  // Sent here by the guard when a session arrived on another business's
  // hostname. Worth explaining: otherwise it reads as being logged out at
  // random.
  const wrongHost = (await searchParams)["wrong-host"] === "1";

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

        {wrongHost ? (
          <p
            role="status"
            className="mt-6 rounded-xl bg-warn-soft px-4 py-3 text-[13px] leading-relaxed text-warn"
          >
            That sign-in belongs to a different business. Sign in again for
            this one.
          </p>
        ) : null}

        <div className="mt-8 rounded-2xl border border-line bg-paper p-6 shadow-soft sm:p-7">
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
