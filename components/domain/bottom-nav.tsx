"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { CalendarDays, CircleUser, House, Trophy, Users } from "lucide-react"

import { cn } from "@/lib/utils"

const TABS = [
  { href: "/today", label: "Today", icon: House },
  { href: "/friends", label: "Friends", icon: Users },
  { href: "/rankings", label: "Ranks", icon: Trophy },
  { href: "/journey", label: "Journey", icon: CalendarDays },
  { href: "/profile", label: "You", icon: CircleUser },
] as const

/** Fixed tab bar with the safe-area inset (iPhone home indicator) and 56px-tall targets. */
export function BottomNav() {
  const pathname = usePathname()
  return (
    <nav
      aria-label="Main"
      className="bg-background/95 supports-[backdrop-filter]:bg-background/80 fixed inset-x-0 bottom-0 z-40 border-t backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto flex max-w-md">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "focus-visible:ring-ring flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
                  active ? "text-foreground" : "text-muted-foreground"
                )}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                {label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
