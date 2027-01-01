import { randomUUID } from "node:crypto"

import { expect, test, type Page } from "@playwright/test"

import { admin } from "./support/admin"
import { signInThroughUi, testEmail } from "./support/auth"
import { finishToday, seedStory, type StoryPerson } from "./support/story"

/**
 * T-113 (R5, R7, R9): Friends with live updates on. The past is seeded before the page opens, so only what the test does
 * arrives live.
 */
test.use({ storageState: { cookies: [], origins: [] } })

async function openLive(page: Page, prefix: string, me: Omit<StoryPerson, "name">, friends: StoryPerson[]) {
  const email = testEmail(prefix)
  await signInThroughUi(page, email, "Ana", "/profile")
  const story = await seedStory(email, me, friends)
  await page.goto("/friends")
  await expect(feed(page)).toBeVisible()
  await expect(page.locator('[data-live="ready"]')).toHaveCount(1, { timeout: 15_000 })
  return story
}
const feed = (page: Page) => page.getByRole("list", { name: "Squad activity" })
const tab = (page: Page) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Friends/ })
/** The feed's lines from the top: dividers and cards. */
const lines = (page: Page) => page.locator('ol[aria-label="Squad activity"] > li').evaluateAll((items) => items.map((item) => item.querySelector("h3, p")!.textContent!.replace(/^Unread: /, "")))

test("a comment you are writing survives a live update, Mark read, and its card moving between New and Earlier", async ({ page }) => {
  test.setTimeout(120_000)
  const { challengeId, friendIds: [ben, chloe] } = await openLive(page, "live-draft", { past: [8] }, [
    { name: "Ben", past: [8], today: 1, shares: false },
    { name: "Chloe", past: [8], today: 2, shares: false },
  ])
  await page.getByRole("button", { name: /^Mark \d+ read$/ }).click()
  await expect(feed(page).getByRole("heading", { name: "New" })).toHaveCount(0, { timeout: 15_000 })

  const thread = page.getByRole("group", { name: "Reactions: Ben's Workout" }).first()
  await thread.getByRole("button", { name: "Comment" }).click()
  const draft = thread.getByRole("textbox")
  await draft.fill("Half a thou")

  // Ben finishes a second task: his card grows, becomes New and goes to the top.
  await finishToday(challengeId, ben, "reading")
  await expect(feed(page).getByText("Ben completed 2 tasks", { exact: true })).toBeVisible({ timeout: 15_000 })
  expect((await lines(page)).slice(0, 3)).toEqual(["New", "Ben completed 2 tasks", "Earlier"])
  await expect(draft).toBeVisible()
  await expect(draft).toHaveValue("Half a thou")
  await expect(draft).toBeFocused() // the keyboard stays up
  await page.keyboard.type("ght")

  // Someone else's update pushes it down, and Mark read moves it back to Earlier.
  await finishToday(challengeId, chloe, "reading")
  await expect(feed(page).getByText("Chloe completed 3 tasks", { exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(draft).toHaveValue("Half a thought")
  await page.getByRole("button", { name: "Mark 2 read" }).click()
  await expect(feed(page).getByRole("heading", { name: "New" })).toHaveCount(0, { timeout: 15_000 })
  await expect(draft).toBeVisible()
  await expect(draft).toHaveValue("Half a thought")
  await thread.getByRole("button", { name: "Post" }).click()
  await expect(thread.getByRole("list", { name: "Comments" }).getByText("Half a thought")).toBeVisible()
})

test("Show older activity works while updates keep arriving, and shows them too", async ({ page }) => {
  test.setTimeout(120_000)
  const { challengeId, friendIds } = await openLive(page, "live-older", { past: [8, 7, 8] }, [
    { name: "Ben", past: [8, 8, 8], today: 1 },
    { name: "Chloe", past: [8, 0, 6], today: 1 },
    { name: "Dev", past: [8, 6, 8], today: 1 },
  ])
  const first = page.getByText("You started the squad", { exact: true })
  await expect(first).toHaveCount(0)
  // Three friends finish four tasks each, some just before the tap and the rest while the older days load.
  const burst = (slots: string[]) => Promise.all(friendIds.flatMap((id) => slots.map((slot) => finishToday(challengeId, id, slot))))
  await burst(["reading", "hydration"])
  const rest = burst(["reflection", "career"])
  await page.getByRole("link", { name: "Show older activity" }).click()
  await rest
  await expect(page).toHaveURL(/\/friends\?past=/, { timeout: 15_000 })
  await expect(first).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole("link", { name: "Show older activity" })).toHaveCount(0)
  for (const name of ["Ben", "Chloe", "Dev"]) await expect(feed(page).getByText(`${name} completed 5 tasks`, { exact: true })).toBeVisible({ timeout: 15_000 })
  // Every finished task of the squad is there exactly once: 23 + 24 + 14 + 22 before, 15 today.
  await expect(page.locator('ol[aria-label="Squad activity"] ul[aria-label="Finished tasks"] > li')).toHaveCount(23 + 24 + 14 + 22 + 15)
})

test("the number on Friends, Mark read and the live message are about the squad on screen, not a second squad", async ({ page }) => {
  test.setTimeout(120_000)
  const { challengeId, userId, friendIds: [ben, chloe] } = await openLive(page, "live-squads", { past: [8] }, [{ name: "Ben", past: [8] }, { name: "Chloe", past: [2] }])
  await page.getByRole("button", { name: /^Mark \d+ read$/ }).click()
  await expect(tab(page)).toHaveAccessibleName("Friends", { timeout: 15_000 })

  const [second, later] = [randomUUID(), new Date(Date.now() + 1000).toISOString()] // joined after the squad on screen
  const made = await admin.from("groups").insert({ id: second, name: "Second squad", created_by: ben })
  if (made.error) throw made.error
  const joined = await admin.from("group_members").insert([{ group_id: second, user_id: ben, role: "admin", joined_at: later }, { group_id: second, user_id: userId, role: "member", joined_at: later }])
  if (joined.error) throw joined.error
  const elsewhere = async (type: string) => {
    const { error } = await admin.from("activity_events").insert({ group_id: second, actor_id: ben, type, payload: { day: 1 }, event_key: `second:${randomUUID()}` })
    if (error) throw error
  }
  const unread = async (groupId: string) => (await admin.from("notifications").select("id, activity_events!inner(group_id)", { count: "exact", head: true }).eq("recipient_id", userId).eq("activity_events.group_id", groupId).is("read_at", null)).count

  const answers: string[] = []
  page.on("response", (r) => void (r.url().includes("/rest/v1/activity_events") && r.request().method() === "GET" && r.text().then((text) => answers.push(text), () => {})))
  for (const type of ["perfect_day", "milestone_reached", "milestone_reached"]) await elsewhere(type)
  await expect.poll(() => answers.filter((answer) => answer.includes(second)).length, { timeout: 30_000 }).toBe(3) // all three arrived; seeded events may still trickle in too
  await expect(page.locator("[data-live]")).toHaveText("")
  await page.reload()
  await expect(feed(page)).toBeVisible() // the feed itself, not its loading screen
  await expect(tab(page)).toHaveAccessibleName("Friends", { timeout: 15_000 })
  await expect(page.getByRole("button", { name: /^Mark/ })).toHaveCount(0)
  await expect(feed(page).getByRole("heading", { name: "New" })).toHaveCount(0, { timeout: 15_000 })
  await expect(page.locator('[data-live="ready"]')).toHaveCount(1, { timeout: 15_000 })

  // This squad's day closes: one unread, live. The message names nobody, and the browser never gets who missed what.
  answers.length = 0
  const { data: challenge } = await admin.from("challenges").select("group_id").eq("id", challengeId).single()
  const closed = await admin.from("activity_events").insert({ group_id: challenge!.group_id, challenge_id: challengeId, actor_id: null, type: "day_missed", payload: { day: 2, members: [{ user_id: chloe, slots: ["reading", "workout"] }] }, event_key: `day_missed:${challengeId}:2` })
  if (closed.error) throw closed.error
  await expect(page.locator("[data-live]")).toHaveText("Day 2 closed", { timeout: 15_000 })
  await expect.poll(() => answers.join()).toContain("day_missed") // the text can arrive after the message is on screen
  expect(answers.join()).not.toMatch(/members|slots|reading|workout/)
  expect(answers.join()).not.toContain(chloe)
  await expect(tab(page)).toHaveAccessibleName("Friends, 1 unread")
  expect((await lines(page)).slice(0, 3)).toEqual(["New", "Day 2 closed", "Earlier"])
  await page.getByRole("button", { name: "Mark 1 read" }).click()
  await expect(tab(page)).toHaveAccessibleName("Friends", { timeout: 15_000 })
  expect([await unread(challenge!.group_id), await unread(second)]).toEqual([0, 3])
})
