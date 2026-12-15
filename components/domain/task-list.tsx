import {
  BookOpen,
  BriefcaseBusiness,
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

const TRACK_HEADINGS: Record<Track, string> = { shared: "Shared commitments", personal: "Personal growth" }

export interface TaskRow {
  id: string
  slotId: string
  track: Track
  xp: number
  done: boolean
  /** Can't be completed yet (photo proof, D-020) */
  locked?: boolean
  offlineStatus?: DraftStatus
}

/**
 * Today's tasks, unfinished first within each track. With `onOpen`, open tasks are buttons that open the completion
 * drawer; done and locked tasks are plain rows (a tap that does nothing would be fake functionality).
 */
export function TaskList({ rows: tasks, onOpen }: { rows: TaskRow[]; onOpen?: (task: TaskRow) => void }) {
  const rank = (t: TaskRow) => (t.done ? 2 : t.locked ? 1 : 0)
  return (
    <div className="space-y-6">
      {(["shared", "personal"] as const).map((track) => {
        const rows = tasks.filter((task) => task.track === track).sort((a, b) => rank(a) - rank(b))
        return (
          <section key={track} aria-labelledby={`track-${track}`}>
            <h2 id={`track-${track}`} className="text-muted-foreground mb-1 text-sm font-semibold tracking-wide uppercase">
              {TRACK_HEADINGS[track]}
            </h2>
            <ul className="divide-y">
              {rows.map((task) => {
                const Icon = SLOT_ICONS[task.slotId] ?? Circle
                const label = SLOT_LABELS[task.slotId] ?? { title: task.slotId, requirement: "" }
                const isDone = task.done
                const tappable = Boolean(onOpen) && !task.done && !task.locked
                const statusLabel = isDone
                  ? "Done"
                  : task.locked
                    ? "Locked"
                    : task.offlineStatus === "pending"
                      ? "Pending"
                      : task.offlineStatus === "retrying"
                        ? "Retrying"
                        : task.offlineStatus === "failed"
                          ? "Retry needed"
                          : task.offlineStatus === "draft"
                            ? "Saved"
                            : "To do"
                const row = (
                  <>
                    <span className="bg-muted flex h-10 w-10 shrink-0 items-center justify-center rounded-full" aria-hidden="true">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-base font-medium", isDone && "text-muted-foreground line-through")}>
                        {label.title}
                      </span>
                      <span className="text-muted-foreground block truncate text-sm">
                        {task.locked ? "Photo proof coming soon" : label.requirement} · {task.xp} XP
                      </span>
                    </span>
                    {/* Status uses an icon and a word, never color alone. The word stays in a text color with
                        at least 4.5:1 contrast; only the icon is green (the light-theme green is 3.1:1, enough
                        for an icon but not for text; review T-001 R1). */}
                    <span data-testid="task-status" className="text-muted-foreground flex shrink-0 items-center gap-1 text-sm">
                      {isDone ? (
                        <CircleCheck className="text-success h-4 w-4" aria-hidden="true" />
                      ) : task.locked ? (
                        <Lock className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Circle className="h-4 w-4" aria-hidden="true" />
                      )}
                      {statusLabel}
                    </span>
                  </>
                )
                return (
                  <li key={task.id}>
                    {tappable ? (
                      <button
                        type="button"
                        onClick={() => onOpen?.(task)}
                        className="hover:bg-muted/50 focus-visible:ring-ring -mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-2 text-left focus-visible:ring-2 focus-visible:outline-none"
                      >
                        {row}
                      </button>
                    ) : (
                      <div className="flex min-h-14 items-center gap-3 py-2">{row}</div>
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
