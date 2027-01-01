import Link from "next/link"

import { PencilUnderline } from "@/components/domain/pencil"
import { cn } from "@/lib/utils"

const VIEWS = [
  { href: "/friends", label: "Activity" },
  { href: "/friends/photos", label: "Photos" },
] as const

/** Friends' two views. Links, not tabs: each has its own address, so Back and reload work. */
export function FriendsViews({ current }: { current: (typeof VIEWS)[number]["href"] }) {
  return (
    <nav aria-label="Friends views" className="-ml-2 flex gap-2">
      {VIEWS.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? "page" : undefined}
          className={cn(
            "focus-visible:ring-ring relative flex min-h-11 items-center rounded-full px-2 text-lg focus-visible:ring-3 focus-visible:outline-none",
            href === current ? "font-bold" : "text-muted-foreground hover:text-foreground font-medium"
          )}
        >
          {label}
          {href === current ? <PencilUnderline className="absolute inset-x-2 bottom-1 w-[calc(100%-1rem)]" /> : null}
        </Link>
      ))}
    </nav>
  )
}
