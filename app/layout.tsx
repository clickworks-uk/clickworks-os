import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

/**
 * Inter, self-hosted as one variable file (SIL OFL — see
 * fonts/Inter-LICENSE.txt). The optical-size axis is pinned to 32 in
 * globals.css, which is the Display cut, so one file covers every weight.
 */
const inter = localFont({
  src: "./fonts/InterVariable.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});

/**
 * Retroica (Runsell Studio, Edi Gunawan) — headings.
 *
 * `declarations` rather than `src` would be neater, but next/font needs the
 * file at build time. It is deliberately not committed to this public
 * repository: see the README. Without it `.font-retro` falls back to Inter
 * and nothing breaks.
 */
const retroica = localFont({
  src: "./fonts/Retroica.woff2",
  variable: "--font-retroica",
  weight: "400",
  style: "normal",
  display: "swap",
  fallback: ["Helvetica Neue", "Arial", "sans-serif"],
});

export const metadata: Metadata = {
  title: "ClickWorks OS",
  description: "Leads, bookings, follow-ups, invoices and reviews in one place.",
  // A business's own operations screen has no business in a search index.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#09090b" };

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB" className={`${inter.variable} ${retroica.variable}`}>
      <body className="font-sans antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-ink focus:px-5 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
