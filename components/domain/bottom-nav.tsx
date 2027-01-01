"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"

import { JourneyIcon, RanksIcon, SquadIcon, TodayIcon, YouIcon } from "@/components/domain/icons"
import { PencilUnderline } from "@/components/domain/pencil"
import { activeTab } from "@/lib/nav"
import { cn } from "@/lib/utils"

const TABS = [
  { href: "/today", label: "Today", icon: TodayIcon },
  { href: "/friends", label: "Friends", icon: SquadIcon },
  { href: "/rankings", label: "Ranks", icon: RanksIcon },
  { href: "/journey", label: "Journey", icon: JourneyIcon },
  { href: "/profile", label: "You", icon: YouIcon },
] as const

/**
 * Fixed tab bar with the safe-area inset (iPhone home indicator) and 56px-tall targets. Friends carries the unread
 * notification count (M2 stage E). The bar is opaque so page text never shows behind the labels (A2), and pages below a
 * tab keep it active: You on /roadmaps and /challenge/* (D9).
 */
export function BottomNav({ unread = 0 }: { unread?: number }) {
  const pathname = usePathname()
  const current = activeTab(pathname)
  const [pending, setPending] = useState<{ href: string; from: string } | null>(null)
  const pendingHref = pending && pending.from === pathname && pending.href !== pathname ? pending.href : null

  return (
    <nav
      aria-label="Main"
      className="bg-background fixed inset-x-0 bottom-0 z-40 border-t"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto flex max-w-md">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = current === href
          const isPending = pendingHref === href
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                prefetch={href === "/today" ? undefined : true}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0 || event.defaultPrevented) return
                  setPending(href === pathname ? null : { href, from: pathname })
                }}
                aria-current={pathname === href ? "page" : active ? "true" : undefined}
                aria-label={href === "/friends" && unread > 0 ? `${label}, ${unread} unread` : undefined}
                className={cn(
                  "focus-visible:ring-ring relative flex min-h-15 flex-col items-center justify-center gap-1 text-[13px] leading-none font-medium transition-[color,opacity,transform] duration-100 active:scale-[0.97] focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
                  active ? "text-foreground font-bold" : isPending ? "text-foreground" : "text-muted-foreground",
                  isPending && "animate-pulse opacity-80"
                )}
              >
                <span className="relative">
                  <Icon className="size-[23px]" aria-hidden="true" />
                  {href === "/friends" && unread > 0 ? (
                    <span aria-hidden="true" className="bg-foreground text-background absolute -top-1.5 -right-3 min-w-4.5 rounded-full px-1 text-center text-xs leading-4.5 font-bold">
                      {unread > 9 ? "9+" : unread}
                    </span>
                  ) : null}
                </span>
                {label}
                {active ? <PencilUnderline className="absolute bottom-1 w-9" /> : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
