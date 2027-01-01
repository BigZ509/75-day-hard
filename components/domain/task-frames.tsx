"use client"

import { Camera, Images, PencilLine } from "lucide-react"
import type * as React from "react"

import { Frame } from "@/components/domain/frame"
import { PencilLoop } from "@/components/domain/pencil"
import { PhotoButton } from "@/components/domain/photo-viewer"
import { useLocalPreview } from "@/components/domain/use-photo-picker"
import type { DraftStatus, TaskDraft } from "@/features/offline/drafts"
import type { TodayTask } from "@/features/today/queries"
import { clockLabel } from "@/lib/challenge/light"
import { SLOT_LABELS } from "@/lib/challenge/slots"
import { photoTitle, type TaskPhoto } from "@/lib/feed/photos"
import { photoUrl } from "@/lib/proof/url"
import { cn } from "@/lib/utils"

/** Every task has its own place on the page, so a thumb learns where things are. Finished tasks keep it. */
const PLACES: Record<string, string> = {
  workout: "col-start-1 col-end-5 row-start-1 row-end-3",
  career: "col-start-5 col-end-7 row-start-1",
  personal_growth: "col-start-5 col-end-7 row-start-2",
  movement: "col-start-1 col-end-4 row-start-3",
  nutrition: "col-start-4 col-end-7 row-start-3",
  reading: "col-start-1 col-end-3 row-start-4",
  hydration: "col-start-3 col-end-5 row-start-4",
  reflection: "col-start-5 col-end-7 row-start-4",
}
const ORDER = Object.keys(PLACES)

interface TaskFramesProps {
  ref?: React.Ref<HTMLOListElement>
  tasks: TodayTask[]
  /** The member's own photos by task id, for the viewer. A frame without an entry shows its photo but can't be opened. */
  photos: ReadonlyMap<string, TaskPhoto>
  /** What is still only on this device for a task: its state, and its photo if the member kept it */
  draftOf: (taskId: string) => TaskDraft | undefined
  /** Accepted a moment ago: its picture develops */
  freshId: string | null
  onOpen: (taskId: string, button: HTMLButtonElement) => void
  onCamera: (taskId: string, button: HTMLButtonElement) => void
  onLibrary: (taskId: string, button: HTMLButtonElement) => void
}

/** The day as one page of frames: empty ones are still to do, a finished one shows its photo or the light of its time. */
export function TaskFrames({ ref, tasks, photos, draftOf, freshId, onOpen, onCamera, onLibrary }: TaskFramesProps) {
  const known = tasks.length === ORDER.length && ORDER.every((slot) => tasks.some((task) => task.slotId === slot))
  const sorted = known ? [...tasks].sort((a, b) => ORDER.indexOf(a.slotId) - ORDER.indexOf(b.slotId)) : tasks
  const all = tasks.length > 0 && tasks.every((task) => task.done)
  return (
    <div className="bleed relative">
      <ol
        ref={ref}
        id="today-tasks"
        tabIndex={-1}
        aria-label="Today's tasks"
        className={cn("grid gap-[3px] outline-none", known ? "grid-cols-6 grid-rows-[132px_132px_188px_118px]" : "auto-rows-[9.5rem] grid-cols-2")}
      >
        {sorted.map((task) => (
          <li
            key={task.id}
            data-task={task.id}
            // Always focusable by code: a sheet can close before the refreshed page shows its task as done.
            tabIndex={-1}
            className={cn("focus-visible:ring-ring relative min-w-0 focus-visible:z-10 focus-visible:ring-3 focus-visible:outline-none", known && PLACES[task.slotId])}
          >
            {task.done ? (
              <Done task={task} photo={photos.get(task.id)} fresh={task.id === freshId} large={task.slotId === "workout"} />
            ) : (
              <Open task={task} draft={draftOf(task.id)} onOpen={onOpen} onCamera={onCamera} onLibrary={onLibrary} />
            )}
          </li>
        ))}
      </ol>
      {all ? <PencilLoop label={`All ${tasks.length} done today`} animate={freshId !== null} page className="inset-0.5 h-[calc(100%-0.25rem)] w-[calc(100%-0.25rem)]" width={5} /> : null}
    </div>
  )
}

const titleOf = (task: TodayTask) => SLOT_LABELS[task.slotId]?.title ?? task.slotId

function Done({ task, photo, fresh, large }: { task: TodayTask; photo?: TaskPhoto; fresh: boolean; large: boolean }) {
  const title = titleOf(task)
  const when = task.minute === null ? "Done" : clockLabel(task.minute)
  const frame = (
    <Frame
      state="done"
      slotId={task.slotId}
      title={title}
      detail={when}
      minute={task.minute ?? 720}
      photo={task.photo ? { src: photoUrl(task.photo.path, large ? "medium" : "small"), alt: `Your ${title} photo`, lazy: false } : undefined}
      onlyYou={task.photo ? !task.photo.shared : undefined}
      compactLabel={task.slotId === "movement"}
      fresh={fresh}
    />
  )
  return (
    <>
      {photo && photo.id === task.photo?.path ? (
        <PhotoButton photo={photo} aria-label={`${photoTitle(photo)} photo, ${when}${task.photo.shared ? "" : ", Only you"}`} className="h-full">
          {frame}
        </PhotoButton>
      ) : (
        frame
      )}
      <span className="sr-only">
        Done, +{task.xp} XP{task.photo?.shared ? ", photo shared with your squad" : ""}
      </span>
    </>
  )
}

type OpenProps = Pick<TaskFramesProps, "onOpen" | "onCamera" | "onLibrary"> & { task: TodayTask; draft?: TaskDraft }

function Open({ task, draft: stored, onOpen, onCamera, onLibrary }: OpenProps) {
  const draft = stored?.status
  const draftPhoto = useLocalPreview(stored?.photo ?? null)
  const title = titleOf(task)
  const kind = task.evidence[0]
  const photo = kind === "photo"
  const camera = photo || kind === "journal_or_photo"
  const need = photo ? "Photo required" : camera ? "Photo or note" : task.minutes ? `${task.minutes} min` : (SLOT_LABELS[task.slotId]?.requirement ?? "")
  // Small frames have room for the XP only; the sheet says what the task needs.
  const small = !camera && !task.minutes
  const large = task.slotId === "workout"
  // A step screenshot is normal proof for Movement, so its library is as easy to reach as its camera.
  const equal = task.slotId === "movement"
  if (task.locked) return <Frame state="open" slotId={task.slotId} title={title} detail="Locked" />
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${title}. ${need}, ${task.xp} XP${draft ? `. ${DRAFT_WORDS[draft]}` : ""}`}
        onClick={(event) => onOpen(task.id, event.currentTarget)}
        className="focus-visible:ring-ring active:[&>span]:bg-accent absolute inset-0 focus-visible:ring-3 focus-visible:outline-none focus-visible:ring-inset"
      >
        <Frame state="open" slotId={task.slotId} title={title} detail={small ? `${task.xp} XP` : `${need}, ${task.xp} XP`} camera={camera} draft={draft} draftPhoto={draftPhoto}>
          {!camera && !draft ? (
            <span aria-hidden="true" className="bg-foreground text-background absolute top-2.5 left-2.5 grid size-9 place-items-center rounded-full">
              <PencilLine className="size-4.5" />
            </span>
          ) : null}
        </Frame>
      </button>
      {/* A draft comes first: the sheet shows it instead of starting a new photo over it. */}
      {camera && !draft ? (
        <div className="pointer-events-none absolute inset-x-0 top-0 bottom-14 flex items-center justify-center gap-5 *:pointer-events-auto">
          <button
            type="button"
            aria-label={`Take ${title} photo`}
            onClick={(event) => onCamera(task.id, event.currentTarget)}
            className={cn(
              "bg-foreground text-background outline-foreground focus-visible:outline-ring grid shrink-0 place-items-center rounded-full outline-3 outline-offset-3 transition-transform active:scale-95 motion-reduce:transition-none",
              large ? "size-17" : "size-13"
            )}
          >
            <Camera className={large ? "size-7" : "size-6"} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={photo ? `Choose ${title} photo` : `Write a ${title} note`}
            onClick={(event) => (photo ? onLibrary : onOpen)(task.id, event.currentTarget)}
            className={cn(
              "grid shrink-0 place-items-center rounded-full transition-transform active:scale-95 motion-reduce:transition-none",
              large ? "size-12" : "size-13",
              equal
                ? "bg-foreground text-background outline-foreground focus-visible:outline-ring outline-3 outline-offset-3"
                : "bg-card text-card-foreground dark:bg-background focus-visible:ring-ring focus-visible:ring-3 focus-visible:outline-none"
            )}
          >
            {photo ? <Images className="size-5.5" aria-hidden="true" /> : <PencilLine className="size-5.5" aria-hidden="true" />}
          </button>
        </div>
      ) : null}
    </>
  )
}

const DRAFT_WORDS: Record<DraftStatus, string> = { draft: "Saved on this device", pending: "Pending, not sent yet", retrying: "Retrying", failed: "Retry needed" }
