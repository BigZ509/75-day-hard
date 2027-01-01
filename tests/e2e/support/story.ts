import { randomUUID } from "node:crypto"

import type { Page } from "@playwright/test"
import sharp from "sharp"

import { seedHistory } from "../../support/history"
import { admin } from "./admin"
import { seedReadyChallenge } from "./seed"

export interface StoryPerson {
  name: string
  /** Finished tasks (0-8) on each past day, oldest first */
  past: number[]
  /** Finished tasks today */
  today?: number
  /** Photos shared with the squad? Default yes */
  shares?: boolean
}

/**
 * A squad with a past, for the social screens (T-107 to T-109): real tasks, XP, feed events at believable times, stored
 * proof photos, and days closed by the real closure. The viewer signed in through the UI; friends are created here.
 * Synthetic data in its own challenge only. Everyone needs the same number of past days.
 */
export async function seedStory(email: string, me: Omit<StoryPerson, "name">, friends: StoryPerson[], squadName = "Dawn Patrol") {
  const { groupId, challengeId, userId } = await seedReadyChallenge(email, squadName)
  const people: (StoryPerson & { id: string })[] = [{ ...me, name: "", id: userId }]
  for (const friend of friends) {
    const { data, error } = await admin.auth.admin.createUser({ email: `story-${randomUUID()}@example.test`, email_confirm: true })
    if (error) throw error
    const named = await admin.from("profiles").update({ handle: friend.name }).eq("user_id", data.user.id)
    if (named.error) throw named.error
    people.push({ ...friend, id: data.user.id })
  }
  seedHistory({ challengeId, adminId: userId, people: people.map((p) => ({ id: p.id, done: [...p.past, p.today ?? 0], shares: p.shares })) })
  await uploadSeededPhotos(challengeId)
  return { groupId, challengeId, userId, friendIds: people.slice(1).map((p) => p.id) }
}

/** Puts a picture behind every photo record that seedHistory made. */
export async function uploadSeededPhotos(challengeId: string) {
  const { data: stored, error: readError } = await admin.from("proof_photos").select("object_path").eq("challenge_id", challengeId).order("created_at")
  if (readError) throw readError
  const paths = stored.map((p) => p.object_path as string)
  const images = await Promise.all(Array.from({ length: 6 }, (_, i) => scene(i)))
  await Promise.all(
    paths.map(async (path, i) => {
      const { error } = await admin.storage.from("proof").upload(path, images[i % images.length], { contentType: "image/jpeg" })
      if (error) throw error
    })
  )
}

/** A friend finishes one more of today's tasks: the event reaches the others live, as from their own phone. No photo. */
export async function finishToday(challengeId: string, userId: string, slotId: string) {
  const { data: task, error } = await admin.from("daily_tasks").update({ status: "completed", completed_at: new Date().toISOString() }).eq("challenge_id", challengeId).eq("user_id", userId).eq("slot_id", slotId).eq("status", "open").select("id, xp, day_index, challenges(group_id)").single()
  if (error) throw error
  const { group_id } = task.challenges as unknown as { group_id: string }
  const posted = await admin.from("activity_events").insert({ group_id, challenge_id: challengeId, actor_id: userId, type: "task_completed", payload: { slot_id: slotId, xp: task.xp, day: task.day_index }, event_key: `task_completed:${task.id}` })
  if (posted.error) throw posted.error
}

/**
 * Keeps live updates away from a page. Seeding days of activity at once sends dozens of notifications within a second, and
 * the page refreshes for them, which no real squad causes. Live updates have their own tests: friends-live.spec.ts, journey.spec.ts.
 */
export async function withoutLiveUpdates(page: Page) {
  await page.routeWebSocket(/\/realtime\//, () => {})
}

/** A plain landscape in one of a few colors, the size the upload route stores: stands in for a phone photo. */
function scene(i: number): Promise<Buffer> {
  const hue = (i * 62 + 18) % 360
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600">
    <defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="hsl(${hue},70%,78%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},55%,52%)"/></linearGradient></defs>
    <rect width="1200" height="1600" fill="url(#g)"/><circle cx="${250 + i * 130}" cy="420" r="130" fill="hsl(48,95%,82%)"/>
    <path d="M0 1000 L330 ${640 + i * 30} L640 980 L900 ${700 - i * 20} L1200 1020 V1600 H0Z" fill="hsl(${hue},30%,38%)"/>
    <path d="M0 1240 Q400 1060 800 1230 T1200 1180 V1600 H0Z" fill="hsl(${(hue + 80) % 360},32%,30%)"/></svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer()
}
