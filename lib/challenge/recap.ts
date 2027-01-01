import { weekOfDay } from "@/lib/challenge/day"
import { SLOT_LABELS } from "@/lib/challenge/slots"

/** One finished week, as get_weekly_recap returns it (T-109): totals only, and nobody but first place is named. */
export interface WeeklyRecap {
  week: number
  firstDay: number
  lastDay: number
  status: "provisional" | "final"
  perfectDays: number
  possibleDays: number
  tasksDone: number
  tasksPossible: number
  /** Everyone who shares first place; empty in a week without activity or when the viewer is alone */
  first: { userId: string; name: string }[]
  mine: { perfectDays: number; tasksDone: number }
  /** The week's most loved photo. `path` is for photoUrl(path, size); `url` is the original */
  photo: { path: string; url: string; userId: string; name: string; isMe: boolean; slotId: string; day: number; reactions: number } | null
}

export type RecapPhoto = NonNullable<WeeklyRecap["photo"]>

const LAST_WEEK = 11

/** The week that ended yesterday, on the first day of the next one; null on every other day. */
export function weekJustEnded(day: number): number | null {
  return day > 1 && weekOfDay(day) !== weekOfDay(day - 1) ? weekOfDay(day - 1) : null
}

/** The words under the week's most loved photo, for the Ranks cover and Today's recap row alike. */
export function recapPhotoText(photo: RecapPhoto): { alt: string; caption: string } {
  const about = `${photo.isMe ? "Your" : `${photo.name}'s`} ${SLOT_LABELS[photo.slotId]?.title ?? "task"}`
  return { alt: `${about} photo, day ${photo.day}`, caption: `${about}, day ${photo.day} · ${count(photo.reactions, "reaction")}` }
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`

/** "You", "Ben", "Ben and you", "Ana, Ben and you": the viewer last, as people say it. */
function names(people: { userId: string; name: string }[], userId: string): string {
  const others = people.filter((p) => p.userId !== userId).map((p) => p.name)
  const all = others.length < people.length ? [...others, others.length ? "you" : "You"] : others
  return all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : (all[0] ?? "")
}

/**
 * The recap's words. It leaves out what would only sting (a zero, a low ratio of your own) and always ends by looking
 * ahead. Nothing here can name last place, a miss or a gap: the data doesn't contain them.
 */
export function recapText(recap: WeeklyRecap, userId: string): { squad: string[]; first: string | null; mine: string | null; ending: string } {
  const ending = recap.week === LAST_WEEK ? "That was the last week. Well done, everyone." : `Week ${recap.week + 1} starts fresh for everyone.`
  if (recap.tasksDone === 0) return { squad: ["A quiet week."], first: null, mine: null, ending }
  const { mine } = recap
  return {
    squad: [
      ...(recap.perfectDays > 0 ? [`${recap.perfectDays} of ${count(recap.possibleDays, "perfect day")}`] : []),
      `${recap.tasksDone} of ${count(recap.tasksPossible, "task")} done`,
    ],
    first: recap.first.length > 0 ? `${names(recap.first, userId)} finished first${recap.first.length > 1 ? " together" : ""}` : null,
    mine: mine.perfectDays > 0 ? `You had ${count(mine.perfectDays, "perfect day")}` : mine.tasksDone > 0 ? `You finished ${count(mine.tasksDone, "task")}` : null,
    ending,
  }
}
