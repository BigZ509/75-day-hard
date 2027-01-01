"use client"

import { ChevronRight, X } from "lucide-react"

import { Avatar } from "@/components/domain/avatar"
import { EmptyFrame, Frame } from "@/components/domain/frame"
import { PencilLoop } from "@/components/domain/pencil"
import { PhotoButton } from "@/components/domain/photo-viewer"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer"
import type { MemberAvatar } from "@/features/avatars/queries"
import { minuteOfDay } from "@/lib/challenge/light"
import { SLOT_LABELS } from "@/lib/challenge/slots"
import { formatEventTime } from "@/lib/feed/format"
import { photoTitle } from "@/lib/feed/photos"
import type { FinishedTask, MemberToday } from "@/lib/feed/squad-today"
import { photoUrl } from "@/lib/proof/url"

/** The squad's day: one row per person with their finished tasks as frames, in the order they finished them (T-110). */
export function SquadToday({ rows, avatars, timeZone }: { rows: MemberToday[]; avatars: ReadonlyMap<string, MemberAvatar>; timeZone: string }) {
  return (
    <ul aria-label="Today" className="space-y-1">
      {rows.map((member) => {
        const avatar = avatars.get(member.userId)?.avatar
        return (
          <li key={member.userId}>
            {member.done > 0 ? (
              <MemberDay member={member} avatar={avatar} timeZone={timeZone} />
            ) : (
              <div className="py-1.5">
                <NameLine member={member} avatar={avatar} />
                {member.total > 0 ? <Strip member={member} timeZone={timeZone} /> : null}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

const progress = ({ done, total }: MemberToday) => (total > 0 ? `${done} of ${total}` : "Goals not approved yet")

function NameLine({ member, avatar }: { member: MemberToday; avatar?: string | null }) {
  return (
    <span className="flex items-center gap-2">
      <Avatar size="small" name={member.name} avatar={avatar} className="size-7" />
      <span className="min-w-0 flex-1 font-semibold wrap-anywhere">{member.isMe ? "You" : member.name}</span>
      <span className="text-muted-foreground flex shrink-0 items-center text-sm tabular-nums">
        {progress(member)}
        {member.done > 0 ? <ChevronRight className="-mr-1 size-4" aria-hidden="true" /> : null}
      </span>
    </span>
  )
}

/** Eight small frames. Decoration for screen readers: the row says the same in words. */
function Strip({ member, timeZone }: { member: MemberToday; timeZone: string }) {
  return (
    <span aria-hidden="true" className="relative mt-2.5 grid grid-cols-8 gap-[2px]">
      {Array.from({ length: member.total }, (_, i) => {
        const task = member.tasks.at(i)
        return (
          <span key={i} className="block aspect-square">
            {task ? <TaskFrame task={task} timeZone={timeZone} /> : <EmptyFrame />}
          </span>
        )
      })}
      {member.perfect ? <PencilLoop /> : null}
    </span>
  )
}

function TaskFrame({ task, timeZone, named }: { task: FinishedTask; timeZone: string; named?: boolean }) {
  return (
    <Frame
      state="done"
      slotId={task.slotId}
      minute={minuteOfDay(task.completedAt, timeZone)}
      photo={task.photo ? { src: photoUrl(task.photo.id, "small"), alt: "" } : undefined}
      title={named ? (SLOT_LABELS[task.slotId]?.title ?? "Task") : undefined}
      detail={named ? formatEventTime(task.completedAt, timeZone) : undefined}
    />
  )
}

/**
 * Eight frames in a row are too narrow to tap one by one (34 px on a small phone), so the whole row opens that person's
 * day, with frames large enough to read and to open.
 */
function MemberDay({ member, avatar, timeZone }: { member: MemberToday; avatar?: string | null; timeZone: string }) {
  const summary = member.perfect ? "Perfect day, 8 of 8" : `${progress(member)} done`
  return (
    <Drawer>
      <DrawerTrigger
        aria-label={`${member.isMe ? "You" : member.name}: ${summary}. Open the day`}
        className="focus-visible:ring-ring block w-full cursor-pointer rounded-lg py-1.5 text-left focus-visible:ring-3 focus-visible:ring-offset-4 focus-visible:ring-offset-background focus-visible:outline-none"
      >
        <NameLine member={member} avatar={avatar} />
        <Strip member={member} timeZone={timeZone} />
      </DrawerTrigger>
      <DrawerContent>
        <div className="space-y-4 overflow-y-auto px-4 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <div className="flex items-start gap-3">
            <Avatar name={member.name} avatar={avatar} className="mt-1" />
            <div className="min-w-0 flex-1">
              <DrawerTitle className="wrap-anywhere">{member.isMe ? "Your day" : `${member.name}'s day`}</DrawerTitle>
              <DrawerDescription>{summary}</DrawerDescription>
            </div>
            <DrawerClose asChild>
              <Button type="button" variant="secondary" size="icon" aria-label="Close day">
                <X aria-hidden="true" />
              </Button>
            </DrawerClose>
          </div>
          <ul aria-label="Finished tasks" className="bleed grid grid-cols-3 gap-[3px]">
            {member.tasks.map((task) => (
              <li key={task.slotId} className="aspect-[4/5]">
                {task.photo ? (
                  <PhotoButton photo={task.photo} aria-label={`${photoTitle(task.photo)} photo, ${formatEventTime(task.completedAt, timeZone)}`} className="h-full">
                    <TaskFrame task={task} timeZone={timeZone} named />
                  </PhotoButton>
                ) : (
                  <TaskFrame task={task} timeZone={timeZone} named />
                )}
              </li>
            ))}
          </ul>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
