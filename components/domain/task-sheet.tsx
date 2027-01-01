"use client"

import { X } from "lucide-react"
import type * as React from "react"

import { Button } from "@/components/ui/button"
import { DrawerClose, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import type { TaskDraft, TaskDraftStore } from "@/features/offline/drafts"
import type { TodayTask } from "@/features/today/queries"

/** Local-draft wiring shared by both sheets (T-005): the stored draft, its store and where changes go. */
export type DraftProps = {
  userId: string
  draft: TaskDraft | null
  store: TaskDraftStore | null
  storageUnavailable: boolean
  onDraftChange: (draft: TaskDraft) => void
  onDiscard: () => void
}

export type TaskSheetProps = DraftProps & {
  task: TodayTask
  squadName: string
  onDone: (message: string) => void
  /** A photo already picked from the task's frame */
  firstPhoto?: File | null
}

/** The task, its goal and a way out. The goal is here, not on the small frame. */
export function TaskSheetHeader({ title, xp, goal, busy }: { title: string; xp: number; goal: string; busy?: boolean }) {
  return (
    <DrawerHeader className="flex-row! items-start gap-3 p-0 px-4 pt-1 pb-3 text-left!">
      <div className="min-w-0 flex-1 pt-2">
        <DrawerTitle>
          {title} <span className="text-muted-foreground text-base font-medium tracking-normal whitespace-nowrap">{xp} XP</span>
        </DrawerTitle>
        <DrawerDescription className="mt-1 text-base leading-snug wrap-anywhere">{goal}</DrawerDescription>
      </div>
      <DrawerClose asChild>
        <Button type="button" variant="secondary" size="icon" disabled={busy} aria-label={`Close ${title}`}>
          <X aria-hidden="true" />
        </Button>
      </DrawerClose>
    </DrawerHeader>
  )
}

/** The part that scrolls, and the part that never does: the main button stays in reach above the phone's edge. */
export function TaskSheetBody({ children }: { children: React.ReactNode }) {
  return <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pb-4">{children}</div>
}
export function TaskSheetFooter({ children }: { children: React.ReactNode }) {
  return <div className="bg-background shrink-0 space-y-2 border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">{children}</div>
}

/** Opt-in only (D-038): a photo stays on this device only when the member asks for it. */
export function KeepPhotoChoice({ checked, disabled, onChange }: { checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="group has-focus-visible:ring-ring relative flex min-h-12 cursor-pointer items-center justify-between gap-3 border-y py-2 has-disabled:opacity-60 has-focus-visible:ring-3">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
        aria-label="Keep photo on this device for offline retry"
      />
      <span className="leading-snug">
        No signal? Keep it on this device
        <span className="text-muted-foreground block text-sm">Sends itself when you&apos;re back online.</span>
      </span>
      <span aria-hidden="true" className="border-input group-has-checked:border-foreground group-has-checked:bg-foreground flex size-6 shrink-0 items-center justify-center rounded-full border-2">
        <svg viewBox="0 0 16 16" className="text-background size-3.5 opacity-0 group-has-checked:opacity-100" fill="none" stroke="currentColor" strokeWidth="2.5">
          <path d="M3 8.500 6.500 12 13 4.500" />
        </svg>
      </span>
    </label>
  )
}
