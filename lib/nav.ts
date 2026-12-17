/*
  The rail. Icons travel as names, not as components: this list is read by a
  server component and handed to a client one, and a React component is a
  function — functions cannot cross that boundary.
*/
export type IconName =
  | "dashboard"
  | "contacts"
  | "bookings"
  | "invoices"
  | "outbox"
  | "automations"
  | "assistant"
  | "knowledge"
  | "settings";

export type NavItem = {
  label: string;
  href: string;
  icon: IconName;
  prefix?: boolean;
};

export type NavGroup = { heading?: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  { items: [{ label: "Dashboard", href: "/", icon: "dashboard" }] },
  {
    heading: "Work",
    items: [
      { label: "Contacts", href: "/contacts", icon: "contacts", prefix: true },
      { label: "Bookings", href: "/bookings", icon: "bookings" },
      { label: "Invoices", href: "/invoices", icon: "invoices" },
    ],
  },
  {
    heading: "Automation",
    items: [
      { label: "Outbox", href: "/outbox", icon: "outbox" },
      { label: "Automations", href: "/automations", icon: "automations" },
      { label: "Assistant", href: "/assistant", icon: "assistant" },
    ],
  },
  {
    heading: "Setup",
    items: [
      { label: "Knowledge", href: "/knowledge", icon: "knowledge" },
      { label: "Settings", href: "/settings", icon: "settings", prefix: true },
    ],
  },
];

/** Longest match wins, so Dashboard does not light up inside Contacts. */
export function isActive(pathname: string, item: NavItem): boolean {
  if (pathname === item.href) return true;
  if (item.href === "/") return false;
  return Boolean(item.prefix) && pathname.startsWith(`${item.href}/`);
}
