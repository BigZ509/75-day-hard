"use client"

import { Flag } from "lucide-react"
import * as React from "react"

import { OwnFrame } from "@/components/domain/day-frames"
import { DaySheet } from "@/components/domain/day-sheet"
import { PencilTick } from "@/components/domain/pencil"
import type { TaskPhoto } from "@/lib/feed/photos"
import { coverOf, dayLabel, type JourneyDay } from "@/lib/journey/days"
import { cn } from "@/lib/utils"

/**
 * The member's own 75 days, edge to edge: seven columns are exactly 44 px wide on a 320 px phone. A closed day shows
 * its photo or color and opens. The number sits on its own small label, so it stays readable on any photo.
 */
export function DayGrid({ days, photos }: { days: JourneyDay[]; photos: ReadonlyMap<string, TaskPhoto> }) {
  const [open, setOpen] = React.useState(false)
  // Kept after closing, so the sheet doesn't empty while it slides away.
  const [selected, setSelected] = React.useState<number | null>(null)
  // Use the current server data after the viewer changes sharing, even while this sheet stays open.
  const day = days.find((d) => d.day === selected) ?? null
  // The sheet has no trigger of its own, so the grid gives the focus back to the day that opened it.
  const opener = React.useRef<HTMLButtonElement | null>(null)
  return (
    <>
      <ol aria-label="Challenge calendar" className="bleed grid grid-cols-7 gap-[2px]">
        {days.map((d) => (
          <li key={d.day} aria-label={dayLabel(d)} aria-current={d.status === "today" ? "date" : undefined} className="relative aspect-square min-w-0">
            {d.frames.length > 0 ? (
              <button
                type="button"
                aria-label={`Open day ${d.day}`}
                className="focus-visible:ring-ring relative block size-full outline-none focus-visible:z-10 focus-visible:ring-3 focus-visible:ring-inset"
                onClick={(event) => {
                  opener.current = event.currentTarget
                  setSelected(d.day)
                  setOpen(true)
                }}
              >
                <Cell day={d} />
              </button>
            ) : (
              <Cell day={d} />
            )}
          </li>
        ))}
      </ol>
      <DaySheet day={day} open={open} onOpenChange={setOpen} onClosed={() => opener.current?.focus()} photos={photos} />
    </>
  )
}

function Cell({ day }: { day: JourneyDay }) {
  const cover = coverOf(day)
  const today = day.status === "today"
  const word = today ? "Today" : day.status === "missed" && !cover ? "Missed" : null
  return (
    <span aria-hidden="true" className={cn("absolute inset-0", !cover && "bg-muted", today && "bg-card inset-ring-foreground inset-ring-2")}>
      {cover ? <OwnFrame frame={cover} named={false} /> : null}
      {word ? (
        <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-xs leading-4 font-semibold">{word}</span>
      ) : null}
      <span className={cn("absolute bottom-0 left-0 px-1 text-xs leading-4 font-semibold tabular-nums", cover ? "bg-background text-foreground" : today ? "" : "text-muted-foreground")}>{day.day}</span>
      {day.status === "perfect" ? <PencilTick className="absolute top-1 right-1" /> : null}
      {day.milestone ? (
        <span className={cn("absolute top-0 left-0 grid size-4 place-items-center", cover && "bg-background")}>
          <Flag className="size-3" strokeWidth={2.5} />
        </span>
      ) : null}
    </span>
  )
}

/** What the marks mean, drawn the way the grid draws them. */
export function DayGridLegend() {
  const swatch = "relative grid size-6 shrink-0 place-items-center"
  return (
    <ul aria-label="Calendar legend" className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-2 text-sm">
      <li className="flex items-center gap-2">
        <PencilTick className="h-3.5 w-4" /> Perfect day
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className={cn(swatch, "bg-card inset-ring-foreground inset-ring-2")} /> Today
      </li>
      <li className="flex items-center gap-2">
        <Flag aria-hidden="true" className="text-foreground size-3.5" strokeWidth={2.5} /> Check-in day
      </li>
    </ul>
  )
}
