"use client"

import { X } from "lucide-react"

import { DayFrames } from "@/components/domain/day-frames"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer"
import type { TaskPhoto } from "@/lib/feed/photos"
import { daySummary, type JourneyDay } from "@/lib/journey/days"

/** Fixed locale and UTC: a date key names a calendar day, so the phone's own time zone must never move it. */
const longDate = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })

/** One closed day, opened from the grid. Everything it shows came with the page; only its photos load now. */
export function DaySheet({ day, open, onOpenChange, onClosed, photos }: { day: JourneyDay | null; open: boolean; onOpenChange: (open: boolean) => void; onClosed: () => void; photos: ReadonlyMap<string, TaskPhoto> }) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          onClosed()
        }}
      >
        {day ? (
          <>
            <div className="flex items-start justify-between gap-3 px-4 pt-3 pb-4">
              <div>
                <DrawerTitle>
                  Day {day.day}
                  {day.status === "perfect" ? ", a perfect day" : ""}
                </DrawerTitle>
                <DrawerDescription className="mt-1">
                  <span className="block">{longDate.format(new Date(`${day.date}T00:00:00Z`))}</span>
                  <span className="block">{daySummary(day.frames)}</span>
                </DrawerDescription>
              </div>
              <DrawerClose asChild>
                <Button variant="secondary" size="icon" aria-label="Close">
                  <X aria-hidden="true" />
                </Button>
              </DrawerClose>
            </div>
            <div className="overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <DayFrames frames={day.frames} photos={photos} />
            </div>
          </>
        ) : null}
      </DrawerContent>
    </Drawer>
  )
}
