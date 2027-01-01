"use client"

import { Dialog } from "radix-ui"
import * as React from "react"

import { OwnFrame } from "@/components/domain/day-frames"
import { PencilLoop } from "@/components/domain/pencil"
import { Button } from "@/components/ui/button"
import { perfectDay, startPerfectDay, type PerfectDay as PerfectDayState, type PerfectDayEvent } from "@/lib/challenge/perfect-day"
import type { DayFrame } from "@/lib/journey/days"

/**
 * Connects the rule in lib/challenge/perfect-day.ts to a list of tasks from the server. Call `accepted` each time the
 * server accepts one, online or by an offline retry; `moment` is the finished day while the page should be open.
 */
export function usePerfectDay<T extends { id: string; done: boolean }>(tasks: T[]) {
  const [state, dispatch] = React.useReducer<PerfectDayState<T>, T[], [PerfectDayEvent<T>]>(perfectDay, tasks, startPerfectDay)
  React.useEffect(() => dispatch({ type: "tasks", tasks }), [tasks])
  const accepted = React.useCallback((taskId: string) => dispatch({ type: "accepted", taskId }), [])
  const close = React.useCallback(() => dispatch({ type: "closed" }), [])
  return { moment: state.moment, accepted, close }
}

interface PerfectDayProps {
  /** The finished day's own tasks, from usePerfectDay. Null while closed. */
  frames: Omit<DayFrame, "taskId" | "xp">[] | null
  day: number
  xp: number
  streak: number
  streakProvisional: boolean
  onClose: () => void
  /** Moves the focus afterwards. Required: this page has no trigger that focus could go back to by itself. */
  onCloseAutoFocus: (event: Event) => void
}

/** The day's own pictures around two words. Any tap, Escape or Enter closes it, from the first moment on. */
export function PerfectDay({ frames, day, xp, streak, streakProvisional, onClose, onCloseAutoFocus }: PerfectDayProps) {
  return (
    <Dialog.Root open={frames !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          onClick={onClose}
          onCloseAutoFocus={onCloseAutoFocus}
          className="bg-background fixed inset-0 z-60 cursor-pointer overflow-y-auto outline-none"
        >
          {frames ? (
            <div className="mx-auto flex min-h-full max-w-md flex-col gap-[3px]">
              <Strip frames={frames.slice(0, 2)} large className="min-h-32 flex-4 grid-cols-[7fr_5fr]" />
              <div className="grid justify-items-center px-4 pt-9 pb-7 text-center">
                <Dialog.Title className="relative px-5 py-2 text-[3.25rem] leading-none font-bold tracking-[-0.045em] whitespace-nowrap max-[350px]:text-[2.75rem]">
                  Perfect day
                  <PencilLoop width={6} animate />
                </Dialog.Title>
                <Dialog.Description asChild>
                  <div className="mt-6 space-y-0.5">
                    <p className="font-semibold">
                      Day {day}, all {frames.length} done, {xp} XP
                    </p>
                    {streak > 0 ? (
                      <p className="text-muted-foreground">
                        {streak}-day streak{streakProvisional ? ", provisional" : ""}
                      </p>
                    ) : null}
                  </div>
                </Dialog.Description>
                <Button variant="secondary" className="mt-4">
                  Back to Today
                </Button>
              </div>
              <Strip frames={frames.slice(2, 5)} className="min-h-22 flex-3 grid-cols-3" />
              <Strip frames={frames.slice(5)} className="min-h-22 flex-3 grid-cols-3" />
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Pictures only: the words above already say that everything is done. */
function Strip({ frames, large, className }: { frames: NonNullable<PerfectDayProps["frames"]>; large?: boolean; className: string }) {
  if (frames.length === 0) return null
  return (
    <div aria-hidden="true" className={`grid gap-[3px] ${className}`}>
      {frames.map((frame) => (
        <OwnFrame key={frame.slotId} frame={frame} named={false} large={large} />
      ))}
    </div>
  )
}
