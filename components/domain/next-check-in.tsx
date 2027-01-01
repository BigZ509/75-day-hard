import { ChevronRight } from "lucide-react"
import Link from "next/link"

import { CheckInIcon } from "@/components/domain/icons"
import type { CheckInRow } from "@/lib/adapters/trophy"
import { MILESTONE_LABELS } from "@/lib/challenge/slots"
import { cn } from "@/lib/utils"

/**
 * Today's next check-in as one row that opens Journey. Check-ins are open on their own day only, so on that day the row is
 * the primary "Check in now".
 */
export function NextCheckIn({ row }: { row: CheckInRow }) {
  const label = MILESTONE_LABELS[row.day] ?? "Check-in"
  return (
    <Link
      href="/journey"
      className={cn(
        "focus-visible:ring-ring focus-visible:ring-offset-background flex min-h-16 items-center gap-3 focus-visible:ring-3 focus-visible:ring-offset-2 focus-visible:outline-none",
        row.isToday ? "bg-primary text-primary-foreground rounded-2xl px-4 py-3" : "border-y py-2"
      )}
    >
      <CheckInIcon className="size-6 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold wrap-anywhere">{row.isToday ? "Check in now" : `Day ${row.day} check-in · ${label}`}</span>
        <span className={cn("block text-sm wrap-anywhere", row.isToday ? "text-primary-foreground/80" : "text-muted-foreground")}>
          {row.isToday ? `Day ${row.day} · ${label} · ${row.when}` : row.when}
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
    </Link>
  )
}
