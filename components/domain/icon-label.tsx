import type * as React from "react"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/** A decorative icon in front of a row's text. Headings have no icon (T-110). */
export function IconLabel({ icon: Icon, children, className }: { icon: LucideIcon; children: React.ReactNode; className?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Icon className={cn("text-muted-foreground size-5 shrink-0", className)} aria-hidden="true" />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </span>
  )
}
