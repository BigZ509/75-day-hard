"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"
import { CalendarDays, CircleUser, House, Trophy, Users } from "lucide-react"

import { cn } from "@/lib/utils"

const TABS = [
  { href: "/today", label: "Today", icon: House },
  { href: "/friends", label: "Friends", icon: Users },
  { href: "/rankings", label: "Ranks", icon: Trophy },
  { href: "/journey", label: "Journey", icon: CalendarDays },
  { href: "/profile", label: "You", icon: CircleUser },
] as const

/**
 * Fixed tab bar with the safe-area inset (iPhone home indicator) and 56px-tall targets. Friends carries the unread
 * notification count (M2 stage E).
 */
export function BottomNav({ unread = 0 }: { unread?: number }) {
  const pathname = usePathname()
  const [pending, setPending] = useState<{ href: string; from: string } | null>(null)
  const pendingHref = pending && pending.from === pathname && pending.href !== pathname ? pending.href : null

  return (
    <nav
      aria-label="Main"
      className="bg-background/95 supports-[backdrop-filter]:bg-background/80 fixed inset-x-0 bottom-0 z-40 border-t backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto flex max-w-md">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href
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
                aria-current={active ? "page" : undefined}
                aria-label={href === "/friends" && unread > 0 ? `${label}, ${unread} unread` : undefined}
                className={cn(
                  "focus-visible:ring-ring flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium transition-[color,opacity,transform] duration-100 active:scale-[0.97] focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
                  active || isPending ? "text-foreground" : "text-muted-foreground",
                  isPending && "animate-pulse opacity-80"
                )}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {href === "/friends" && unread > 0 ? (
                    <span aria-hidden="true" className="bg-foreground text-background absolute -top-1.5 -right-2.5 min-w-4 rounded-full px-1 text-center text-[10px] leading-4 font-semibold">
                      {unread > 9 ? "9+" : unread}
                    </span>
                  ) : null}
                </span>
                {label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
