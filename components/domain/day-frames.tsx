import { Frame } from "@/components/domain/frame"
import { PhotoButton } from "@/components/domain/photo-viewer"
import { clockLabel } from "@/lib/challenge/light"
import { SLOT_LABELS } from "@/lib/challenge/slots"
import { photoTitle, type TaskPhoto } from "@/lib/feed/photos"
import type { DayFrame } from "@/lib/journey/days"
import { photoUrl } from "@/lib/proof/url"
import { cn } from "@/lib/utils"

/**
 * One of the member's own tasks as a frame. Never for a friend's: it shows private photos. `large` asks for the whole
 * picture instead of the square copy, whose sides a tall frame would cut off (a step count, for example).
 */
export function OwnFrame({ frame, named = true, large = false }: { frame: Omit<DayFrame, "taskId" | "xp">; named?: boolean; large?: boolean }) {
  const title = SLOT_LABELS[frame.slotId]?.title ?? "Task"
  if (!frame.done || frame.minute === null) return <Frame state="open" slotId={frame.slotId} title={named ? title : undefined} detail="Not finished" />
  const minute = frame.minute
  return (
    <Frame
      state="done"
      slotId={frame.slotId}
      title={named ? title : undefined}
      detail={clockLabel(minute)}
      minute={minute}
      photo={frame.photo ? { src: photoUrl(frame.photo.path, large ? "medium" : "small"), alt: named ? `Your ${title} photo` : "" } : undefined}
      onlyYou={named && frame.photo !== null && !frame.photo.shared}
    />
  )
}

/** A closed day's frames: two large ones, then rows of three. Anything but eight tasks falls back to an even grid. */
export function DayFrames({ frames, photos }: { frames: DayFrame[]; photos: ReadonlyMap<string, TaskPhoto> }) {
  const eight = frames.length === 8
  return (
    <ul className={cn("grid gap-[3px]", eight ? "grid-cols-6" : "grid-cols-2")}>
      {frames.map((frame, i) => {
        const photo = photos.get(frame.taskId)
        const tile = <OwnFrame frame={frame} />
        return (
          <li key={frame.taskId} className={cn(eight ? (i < 2 ? "col-span-3 h-44" : "col-span-2 h-34") : "h-34")}>
            {photo && photo.mine && frame.photo?.path === photo.id ? (
              <PhotoButton photo={photo} aria-label={`${photoTitle(photo)} photo${photo.mine.shared ? "" : ", Only you"}`} className="h-full">
                {tile}
              </PhotoButton>
            ) : tile}
          </li>
        )
      })}
    </ul>
  )
}
