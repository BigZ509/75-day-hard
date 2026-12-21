import {
  BookOpen,
  BriefcaseBusiness,
  Camera,
  ChevronRight,
  Circle,
  CircleCheck,
  Dumbbell,
  Footprints,
  GlassWater,
  Lock,
  NotebookPen,
  Salad,
  Sprout,
  type LucideIcon,
} from "lucide-react"

import { SLOT_LABELS, type Track } from "@/lib/challenge/slots"
import type { DraftStatus } from "@/features/offline/drafts"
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

const OFFLINE_LABELS: Record<DraftStatus, string> = { draft: "Saved", pending: "Pending", retrying: "Retrying", failed: "Retry needed" }

const TRACK_HEADINGS: Record<Track, string> = { shared: "Shared commitments", personal: "Personal growth" }

export interface TaskRow {
  id: string
  slotId: string
  track: Track
  xp: number
  done: boolean
  evidence: string[]
  minutes: number | null
  locked?: boolean
  offlineStatus?: DraftStatus
}

/**
 * Today's tasks, unfinished first within each track. With `onOpen`, open tasks are buttons that open the completion
 * drawer; done and locked tasks are plain rows (a tap that does nothing would be fake functionality).
 */
export function TaskList({ rows: tasks, onOpen }: { rows: TaskRow[]; onOpen?: (task: TaskRow, trigger: HTMLButtonElement) => void }) {
  const rank = (t: TaskRow) => (t.done ? 2 : t.locked ? 1 : 0)
  return (
    <div className="space-y-6">
      {(["shared", "personal"] as const).map((track) => {
        const rows = tasks.filter((task) => task.track === track).sort((a, b) => rank(a) - rank(b))
        return (
          <section key={track} aria-labelledby={`track-${track}`}>
            <div className="mb-1 flex items-baseline justify-between gap-2">
              <h2 id={`track-${track}`} className="text-lg font-semibold tracking-tight">{TRACK_HEADINGS[track]}</h2>
              <span className="text-muted-foreground text-sm tabular-nums">{rows.filter((row) => row.done).length}/{rows.length}</span>
            </div>
            <ul className="divide-y">
              {rows.map((task) => {
                const Icon = SLOT_ICONS[task.slotId] ?? Circle
                const label = SLOT_LABELS[task.slotId] ?? { title: task.slotId, requirement: "" }
                const isDone = task.done
                const tappable = Boolean(onOpen) && !task.done && !task.locked
                const photo = task.evidence[0] === "photo"
                const requirement = photo ? "Photo required" : task.slotId === "nutrition" ? "Meal log" : task.minutes ? `${task.minutes} min log` : label.requirement
                // A local draft's state (T-005) replaces the requirement line; it never means XP was awarded.
                const offlineLabel = task.offlineStatus ? OFFLINE_LABELS[task.offlineStatus] : null
                const row = (
                  <>
                    <span
                      className={cn(
                        "flex size-10 shrink-0 items-center justify-center rounded-xl",
                        isDone ? "bg-success/10 text-success" : photo ? "bg-warning/15 text-amber-800 dark:text-warning" : "bg-muted"
                      )}
                      aria-hidden="true"
                    >
                      <Icon className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-base font-medium", isDone && "text-muted-foreground")}>{label.title}</span>
                      <span data-testid="task-status" className="text-muted-foreground flex items-center gap-1.5 text-sm">
                        {photo && tappable && !offlineLabel ? <Camera className="size-3.5 shrink-0" aria-hidden="true" /> : null}
                        {isDone ? "Done" : task.locked ? "Locked" : (offlineLabel ?? requirement)}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-medium tabular-nums">{task.xp} XP</span>
                    {isDone ? (
                      <CircleCheck className="text-success size-5" aria-hidden="true" />
                    ) : task.locked ? (
                      <Lock className="text-muted-foreground size-5" aria-hidden="true" />
                    ) : tappable ? (
                      <ChevronRight className="text-muted-foreground size-5" aria-hidden="true" />
                    ) : null}
                  </>
                )
                return (
                  <li key={task.id}>
                    {tappable ? (
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={(event) => onOpen?.(task, event.currentTarget)}
                        className="hover:bg-muted/50 focus-visible:ring-ring -mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-2.5 text-left focus-visible:ring-2 focus-visible:outline-none"
                      >
                        {row}
                      </button>
                    ) : (
                      <div className="flex min-h-14 items-center gap-3 py-2.5">{row}</div>
                    )}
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
