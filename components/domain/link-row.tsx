import { ChevronRight, type LucideIcon } from "lucide-react"
import Link from "next/link"

/** A settings row that opens another screen: icon, label, chevron. The list around it draws the hairlines. */
export function LinkRow({ href, icon: Icon, label }: { href: string; icon: LucideIcon; label: string }) {
  return (
    <Link href={href} className="focus-visible:ring-ring active:bg-accent -mx-2 flex min-h-14 items-center gap-3.5 rounded-lg px-2 py-2 focus-visible:ring-[3px] focus-visible:outline-none">
      <Icon className="size-[22px] shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
      <ChevronRight className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
    </Link>
  )
}
