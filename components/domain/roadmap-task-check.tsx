"use client"

import { Check } from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { moveRoadmapTaskToToday, setRoadmapTaskDone } from "@/features/roadmaps/actions"
import { cn } from "@/lib/utils"

/**
 * A roadmap task's done checkbox (a transparent native checkbox covering a 44px row). The tick shows at once; if the save fails it
 * flips back and says so. Ticking earns no XP: roadmaps never touch scoring. `disabled` (an archived roadmap) keeps the
 * row and its state readable but can't be changed; the database refuses the change anyway.
 */
export function RoadmapTaskCheck({ id, title, done, meta, disabled = false }: { id: string; title: string; done: boolean; meta?: string; disabled?: boolean }) {
  const router = useRouter()
  const [shown, setShown] = React.useOptimistic(done)
  const [error, setError] = React.useState("")
  const [, startTransition] = React.useTransition()

  const toggle = (next: boolean) => {
    setError("")
    startTransition(async () => {
      setShown(next) // reverts to the saved `done` on its own when the transition ends
      const result = await setRoadmapTaskDone(id, next)
      if (result.error) setError("Couldn't save. Try again.")
      else router.refresh()
    })
  }

  return (
    <div>
      {/* Same pattern as the photo-sharing toggle in today-tasks.tsx: the real checkbox covers the whole row
          (a 44px tap target, per DESIGN_SYSTEM.md) but is transparent; the box below is only its picture. */}
      <label
        className={cn(
          "has-focus-visible:ring-ring relative flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-1.5 has-focus-visible:ring-2",
          disabled ? "cursor-default" : "hover:bg-muted/50 cursor-pointer"
        )}
      >
        <input
          type="checkbox"
          checked={shown}
          disabled={disabled}
          onChange={(event) => toggle(event.target.checked)}
          className="absolute inset-0 size-full cursor-pointer appearance-none rounded-md opacity-0 disabled:cursor-default"
        />
        <span
          aria-hidden="true"
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded border-2",
            shown ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground",
            // Only the box fades (the task text keeps full contrast), so a locked checkbox doesn't look tappable.
            disabled && "border-dashed opacity-50"
          )}
        >
          {shown ? <Check className="size-3.5" strokeWidth={3} /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block wrap-anywhere", shown && "text-muted-foreground line-through")}>{title}</span>
          {meta ? <span className="text-muted-foreground block text-sm">{meta}</span> : null}
        </span>
      </label>
      {error ? (
        <p role="alert" className="text-destructive px-2 text-sm">
          {error}
        </p>
      ) : null}
    </div>
  )
}

/** Reschedules an overdue task to today (in the roadmap's own time zone, decided on the server). */
export function RoadmapMoveToToday({ id }: { id: string }) {
  const router = useRouter()
  const [error, setError] = React.useState("")
  const [pending, startTransition] = React.useTransition()
  const move = () =>
    startTransition(async () => {
      const result = await moveRoadmapTaskToToday(id)
      setError(result.error ?? "")
      if (!result.error) router.refresh()
    })
  return (
    <div className="px-2">
      <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={move}>
        {pending ? "Moving…" : "Move to today"}
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  )
}
