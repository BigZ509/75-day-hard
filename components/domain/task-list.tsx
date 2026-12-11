import {
  BookOpen,
  BriefcaseBusiness,
  Circle,
  CircleCheck,
  Dumbbell,
  Footprints,
  GlassWater,
  NotebookPen,
  Salad,
  Sprout,
  type LucideIcon,
} from "lucide-react"

import { SLOT_LABELS, type Slot, type Track } from "@/lib/challenge/slots"
import { cn } from "@/lib/utils"

const SLOT_ICONS: Record<string, LucideIcon> = {
  workout: Dumbbell,
  movement: Footprints,
  nutrition: Salad,
  reading: BookOpen,
  hydration: GlassWater,
  reflection: NotebookPen,
  career: BriefcaseBusiness,
  personal_growth: Sprout,
}

const TRACK_HEADINGS: Record<Track, string> = { shared: "Shared commitments", personal: "Personal growth" }

/**
 * Today's tasks, unfinished first within each track. Rows are not tappable yet: the proof drawer arrives in
 * T04, and a tap that does nothing would be fake functionality.
 */
export function TaskList({ slots, completedIds }: { slots: Slot[]; completedIds: string[] }) {
  const done = new Set(completedIds)
  return (
    <div className="space-y-6">
      {(["shared", "personal"] as const).map((track) => {
        const rows = slots
          .filter((slot) => slot.track === track)
          .sort((a, b) => Number(done.has(a.id)) - Number(done.has(b.id)))
        return (
          <section key={track} aria-labelledby={`track-${track}`}>
            <h2 id={`track-${track}`} className="text-muted-foreground mb-1 text-sm font-semibold tracking-wide uppercase">
              {TRACK_HEADINGS[track]}
            </h2>
            <ul className="divide-y">
              {rows.map((slot) => {
                const Icon = SLOT_ICONS[slot.id] ?? Circle
                const label = SLOT_LABELS[slot.id] ?? { title: slot.id, requirement: "" }
                const isDone = done.has(slot.id)
                return (
                  <li key={slot.id} className="flex min-h-14 items-center gap-3 py-2">
                    <span className="bg-muted flex h-10 w-10 shrink-0 items-center justify-center rounded-full" aria-hidden="true">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-base font-medium", isDone && "text-muted-foreground line-through")}>
                        {label.title}
                      </span>
                      <span className="text-muted-foreground block truncate text-sm">
                        {label.requirement} · {slot.xp} XP
                      </span>
                    </span>
                    {/* Status uses an icon and a word, never color alone. The word stays in a text color with
                        at least 4.5:1 contrast; only the icon is green (the light-theme green is 3.1:1, enough
                        for an icon but not for text; review T-001 R1). */}
                    <span data-testid="task-status" className="text-muted-foreground flex shrink-0 items-center gap-1 text-sm">
                      {isDone ? (
                        <CircleCheck className="text-success h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Circle className="h-4 w-4" aria-hidden="true" />
                      )}
                      {isDone ? "Done" : "To do"}
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
