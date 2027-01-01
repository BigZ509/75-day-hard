import type * as React from "react"
import { ChevronDown, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * The tappable line of a <details> section, with an arrow that turns when it opens. `flex` on a <summary> removes the
 * browser's own triangle, so without this nothing says the section expands (D9). The arrow reads its own <details>
 * only, so sections can be nested. `quiet` is for edit and history lines below something more important.
 */
export function DisclosureSummary({ icon: Icon, quiet = false, children }: { icon?: LucideIcon; quiet?: boolean; children: React.ReactNode }) {
  return (
    <summary
      className={cn(
        "focus-visible:ring-ring flex cursor-pointer items-center rounded-lg focus-visible:ring-[3px] focus-visible:outline-none",
        quiet ? "text-muted-foreground min-h-11 gap-1.5 text-sm font-medium" : "min-h-14 gap-3.5"
      )}
    >
      {Icon ? <Icon className="size-[22px] shrink-0" aria-hidden="true" /> : null}
      <span className={quiet ? undefined : "flex-1"}>{children}</span>
      <ChevronDown className={cn("text-muted-foreground shrink-0 motion-safe:transition-transform [[open]>summary>&]:rotate-180", quiet ? "size-4" : "size-5")} aria-hidden="true" />
    </summary>
  )
}
