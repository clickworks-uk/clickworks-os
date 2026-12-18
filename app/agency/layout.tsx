import Link from "next/link";
import { requireAgency } from "@/lib/auth/guards";
import { Wordmark } from "@/components/Wordmark";
import { signOutAction } from "@/app/(app)/actions";

/**
 * The agency's own shell.
 *
 * Deliberately not the client shell: a Clickworks person looking across
 * forty businesses should never be one misread breadcrumb away from
 * thinking they are inside one of them.
 */
export default async function AgencyLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await requireAgency();

  return (
    <div className="min-h-screen bg-paper-soft">
      <header className="sticky top-0 z-40 border-b border-line bg-ink">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-5">
          <Link href="/agency" aria-label="ClickWorks agency" className="flex items-center gap-2">
            <span className="text-[24px] leading-none">
              <Wordmark onDark alt="" />
            </span>
            <span className="font-retro text-[13px] tracking-tight text-white/60">
              Agency
            </span>
          </Link>

          <div className="ml-auto flex items-center gap-4">
            <span className="hidden text-[13px] text-white/60 sm:inline">
              {session.user.email}
            </span>
            <form action={signOutAction}>
              <button
                type="submit"
                className="rounded-full border border-white/25 px-4 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-white/10"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-6xl px-5 py-8 lg:py-10">
        {children}
      </main>

      <footer className="px-5 pb-10 text-center text-[12px] text-ink-muted">
        Read-only. Nothing on these pages can change a client&rsquo;s data.
      </footer>
    </div>
  );
}
