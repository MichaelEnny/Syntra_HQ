/** Only pages that exist. Project pages (Knowledge, Customize, Install, Conversations) come later. */
export const NAV_ITEMS = [
  { href: "/dashboard", label: "Projects" },
  { href: "/dashboard/billing", label: "Billing" },
] as const;

/** `/dashboard` is active only on itself; other items also on their subpages. */
export function isActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard" || pathname === "/dashboard/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
