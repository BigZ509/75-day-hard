import { ChevronRight } from "lucide-react"
import Link from "next/link"

import { lightAt } from "@/lib/challenge/light"
import { rollLine } from "@/lib/challenge/roll"

/**
 * The squad's day as one strip: a frame for every task of everyone, filled in the order they were finished, with a mark at
 * halfway. Colors only: photos and names are one tap away, on Friends.
 */
export function SquadRoll({ minutes, total }: { minutes: number[]; total: number }) {
  return (
    <Link href="/friends" className="bleed focus-visible:ring-ring block space-y-2.5 py-1 focus-visible:ring-3 focus-visible:outline-none focus-visible:ring-inset">
      <span className="flex items-center justify-between gap-3 px-4">
        <span className="min-w-0">
          <span className="block font-semibold tabular-nums">
            {minutes.length} of {total} on today&apos;s roll
          </span>
          <span className="text-muted-foreground block text-sm">{rollLine(minutes.length, total)}</span>
        </span>
        <ChevronRight className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
      </span>
      <span aria-hidden="true" className="relative block">
        <span className="flex h-9 gap-px">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className="bg-muted min-w-0 flex-1" style={i < minutes.length ? { backgroundColor: lightAt(minutes[i]).color } : undefined} />
          ))}
        </span>
        <span className="bg-foreground ring-background absolute -inset-y-1 left-1/2 w-[3px] -translate-x-1/2 ring-2" />
      </span>
    </Link>
  )
}
