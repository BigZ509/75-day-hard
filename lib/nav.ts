export type TabHref = "/today" | "/friends" | "/rankings" | "/journey" | "/profile"

/** Screens reached from You: roadmaps, and the challenge's rules, goals, dates and approvals. */
const YOU_SECTIONS = ["/roadmaps", "/challenge"]

/** The tab a page belongs to, so the tab bar always shows where you are, also on pages below a tab (D9). */
export function activeTab(pathname: string): TabHref | null {
  const within = (base: string) => pathname === base || pathname.startsWith(`${base}/`)
  if (YOU_SECTIONS.some(within)) return "/profile"
  return (["/today", "/friends", "/rankings", "/journey", "/profile"] as const).find(within) ?? null
}
