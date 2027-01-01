"use client"

import { Check } from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { InlineError } from "@/components/domain/inline-error"
import { Button } from "@/components/ui/button"
import { moveRoadmapTaskToToday, setRoadmapTaskDone } from "@/features/roadmaps/actions"
import { cn } from "@/lib/utils"

/**
 * A roadmap task's done checkbox (a transparent native checkbox covering a 48px row). The tick shows at once; if the save fails it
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
      {/* The real checkbox covers the whole row (at least a 44px target) but is transparent; the box below is only its
          picture. The row reaches 8px past the text column on both sides, so the box lines up with the text above it. */}
      <label
        className={cn(
          "has-focus-visible:ring-ring relative -mx-2 flex min-h-12 items-center gap-3 rounded-lg px-2 py-2 has-focus-visible:ring-[3px]",
          disabled ? "cursor-default" : "active:bg-accent cursor-pointer"
        )}
      >
        <input
          type="checkbox"
          checked={shown}
          disabled={disabled}
          onChange={(event) => toggle(event.target.checked)}
          className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0 disabled:cursor-default"
        />
        <span
          aria-hidden="true"
          className={cn(
            "flex size-6 shrink-0 items-center justify-center rounded-md border-2",
            shown ? "border-primary bg-primary text-primary-foreground" : "border-input",
            // Only the box fades (the task text keeps full contrast), so a locked checkbox doesn't look tappable.
            disabled && "border-dashed opacity-50"
          )}
        >
          {shown ? <Check className="size-4" strokeWidth={3} /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block wrap-anywhere", shown && "text-muted-foreground line-through")}>{title}</span>
          {meta ? <span className="text-muted-foreground block text-sm">{meta}</span> : null}
        </span>
      </label>
      {error ? (
        <InlineError className="pb-2">{error}</InlineError>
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
    <div>
      <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={move}>
        {pending ? "Moving…" : "Move to today"}
      </Button>
      {error ? (
        <InlineError className="pt-2">{error}</InlineError>
      ) : null}
    </div>
  )
}
