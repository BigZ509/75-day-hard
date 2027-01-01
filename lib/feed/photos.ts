import { SLOT_LABELS } from "@/lib/challenge/slots"

/** A task photo this viewer may open now (T-108, T-110): everything the photo viewer shows, apart from its reactions. */
export interface TaskPhoto {
  /** Its path, for photoUrl: /api/photo checks access again on every request (D-029) */
  id: string
  userId: string
  name: string
  isMe: boolean
  slotId: string
  /** Challenge day (1-75) */
  day: number
  createdAt: string
  /** The feed event that carries its reactions and comments */
  eventId: string | null
  /** Only on the viewer's own photos: who sees it now, and the task to change that for. Never set for anyone else. */
  mine?: { taskId: string; shared: boolean }
}

/** "Ben's Workout" or "Your Workout". */
export const photoTitle = (photo: Pick<TaskPhoto, "isMe" | "name" | "slotId">): string => `${photo.isMe ? "Your" : `${photo.name}'s`} ${SLOT_LABELS[photo.slotId]?.title ?? "Task"}`

/** Photos (newest first) under their challenge day, latest day first. */
export function photosByDay(photos: TaskPhoto[]): { day: number; photos: TaskPhoto[] }[] {
  const days = new Map<number, TaskPhoto[]>()
  for (const photo of photos) days.set(photo.day, [...(days.get(photo.day) ?? []), photo])
  return [...days].sort(([a], [b]) => b - a).map(([day, list]) => ({ day, photos: list }))
}
