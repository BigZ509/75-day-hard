import { expect, test, type Locator, type Page } from "@playwright/test"

import { admin } from "./support/admin"
import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { seedStory, type StoryPerson } from "./support/story"

/** T-110: the squad's day on Friends, and the author's choice of who sees a photo. */
test.use({ storageState: { cookies: [], origins: [] } })
const SAVED = { timeout: 15_000 } // a server action that also refreshes the page, on a busy machine
const LONG_NAME = "Alexandra Montgomery-Whitfield" // 30 characters, the longest a name can be

async function open(page: Page, friends: StoryPerson[], me = { past: [8], today: 3 }) {
  const email = testEmail("friends-today")
  await signInThroughUi(page, email, "Ana", "/profile")
  const squad = await seedStory(email, me, friends)
  const chosen = await admin.from("profiles").update({ avatar: "night-owl" }).eq("user_id", squad.friendIds[0])
  if (chosen.error) throw chosen.error
  await page.goto("/friends")
  return squad
}
const row = (page: Page, name: string) => page.getByRole("list", { name: "Today", exact: true }).getByRole("button", { name: new RegExp(`^${name}: `) })

test("shows everyone's day, opens a person's day and a photo in it, and comes back step by step", async ({ page }) => {
  test.setTimeout(120_000)
  await open(page, [
    { name: "Ben", past: [8], today: 8 },
    { name: LONG_NAME, past: [4], today: 2, shares: false },
    { name: "Eli", past: [1] },
  ])
  const today = page.getByRole("region", { name: "Dawn Patrol" })
  await expect(today.getByText("13 of 32")).toBeVisible()
  await expect(row(page, "You")).toHaveAccessibleName("You: 3 of 8 done. Open the day")
  await expect(row(page, "Ben")).toHaveAccessibleName("Ben: Perfect day, 8 of 8. Open the day")
  await expect(today.getByText("0 of 8")).toBeVisible() // Eli: nothing to open yet, and no comment on it
  await expect(row(page, "Eli")).toHaveCount(0)

  // Ben chose an avatar; the others show their initial. The same one is on his feed card.
  const avatar = (of: Locator) => of.locator('[data-slot="avatar"]').first()
  await expect(avatar(row(page, "Ben")).locator("img")).toHaveAttribute("src", /night-owl/)
  await expect(avatar(row(page, LONG_NAME))).toHaveText("A")
  await expect(avatar(page.locator('ol[aria-label="Squad activity"] > li').filter({ hasText: "Ben completed 8 tasks" }).first()).locator("img")).toHaveAttribute("src", /night-owl/)

  // Private photos: two colored frames like any other task, and no word about them.
  const long = row(page, LONG_NAME)
  await expect(long.locator('[data-frame="color"]')).toHaveCount(2)
  await expect(long.locator('[data-frame="photo"], img')).toHaveCount(0)
  await expect(page.getByText(/private|only you/i)).toHaveCount(0)
  await expectPhoneRules(page)

  await row(page, "Ben").click()
  const day = page.getByRole("dialog", { name: "Ben's day" })
  await expect(day.getByRole("list", { name: "Finished tasks" }).getByRole("listitem")).toHaveCount(8)
  const photo = day.getByRole("button", { name: /^Ben's Workout photo/ })
  await expectPhoneRules(page)
  await photo.press("Enter")
  const viewer = page.getByRole("dialog", { name: "Ben's Workout" })
  await expect(avatar(viewer).locator("img")).toHaveAttribute("src", /night-owl/)
  await expect(viewer.getByRole("link", { name: "View full size" })).toHaveAttribute("href", /^\/api\/photo\?path=[^&]+$/)
  await expect(viewer.getByRole("group", { name: "Who sees this photo?" })).toHaveCount(0) // not Ana's photo
  await expectPhoneRules(page)
  await page.keyboard.press("Escape")
  await expect(viewer).toBeHidden()
  await expect(photo).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(day).toBeHidden()
  await expect(row(page, "Ben")).toBeFocused()
})

test("the author changes who sees a photo; it follows everywhere, and a failure changes nothing", async ({ page }) => {
  test.setTimeout(120_000)
  const { challengeId, userId } = await open(page, [{ name: "Ben", past: [8], today: 1 }])
  const stored = async () => {
    const { data } = await admin.from("proof_photos").select("shared, daily_tasks!inner(day_index, slot_id)").eq("challenge_id", challengeId).eq("user_id", userId).eq("daily_tasks.day_index", 2).eq("daily_tasks.slot_id", "workout").single()
    return data!.shared
  }
  await page.goto("/friends/photos")
  const tile = page.getByRole("button", { name: "Your Workout photo, day 2" })
  await tile.click()
  const viewer = page.getByRole("dialog", { name: "Your Workout" })
  const squad = viewer.getByRole("radio", { name: "Dawn Patrol" })
  const onlyYou = viewer.getByRole("radio", { name: "Only you" })
  await expect(squad).toBeChecked()
  await expect(viewer.getByText("Reactions and comments stay on the finished task.")).toBeVisible()

  // The server can't be reached: the choice stays, and it says who still sees the photo.
  await page.route("**/friends/photos", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()))
  await onlyYou.click()
  await expect(viewer.getByRole("alert")).toContainText("Your squad can still see this photo.")
  await expect(squad).toBeChecked()
  expect(await stored()).toBe(true)
  await page.unroute("**/friends/photos")

  // Now private. The tile leaves the wall at once, and the viewer stays open to change it back.
  await onlyYou.click()
  await expect(viewer.getByRole("status")).toHaveText("Saved. Only you can see this photo now.", SAVED)
  await expect(onlyYou).toBeChecked()
  expect(await stored()).toBe(false)
  await expect(page.locator('#wall img[alt="Your Workout photo, day 2"]')).toHaveCount(0)
  await expectPhoneRules(page)
  await squad.click()
  await expect(viewer.getByRole("status")).toHaveText("Saved. Your squad can see this photo now.", SAVED)
  expect(await stored()).toBe(true)

  // Private again, then closed: the focus has a place to go, and Friends treats the task like one without a photo.
  await onlyYou.click()
  await expect(onlyYou).toBeChecked(SAVED)
  await viewer.getByRole("button", { name: "Close photo" }).click()
  await expect(viewer).toBeHidden()
  await expect(page.locator("#wall")).toBeFocused()
  await page.goto("/friends")
  await expect(page.getByRole("img", { name: "Your Movement photo" }).first()).toBeVisible()
  await expect(page.getByRole("list", { name: "Squad activity" }).getByText("You completed 3 tasks", { exact: true })).toBeVisible()
  await expect(page.locator('ol[aria-label="Squad activity"] > li').filter({ hasText: "You completed 3 tasks" }).getByRole("img")).toHaveCount(1)
})

test("a friend loses the photo on every screen and by its link, and gets it back", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(150_000)
  const { groupId } = await open(page, [{ name: "Ben", past: [8] }])
  const context = await browser.newContext({ ...info.project.use, baseURL, storageState: { cookies: [], origins: [] } })
  try {
    const friend = await context.newPage()
    const email = testEmail("friends-mate")
    await signInThroughUi(friend, email, "Cleo", "/profile")
    const link = await admin.auth.admin.generateLink({ type: "magiclink", email })
    if (link.error) throw link.error
    const joined = await admin.from("group_members").insert({ group_id: groupId, user_id: link.data.user.id })
    if (joined.error) throw joined.error

    /** Where Cleo meets the photo: the squad's day, the feed and the wall. */
    const tile = friend.getByRole("button", { name: "Ana's Workout photo, day 2" })
    const card = friend.locator('ol[aria-label="Squad activity"] > li').filter({ hasText: "Ana completed 3 tasks" })
    const seen = async (count: 0 | 1) => {
      await friend.goto("/friends/photos")
      await expect(friend.getByRole("button", { name: "Ana's Movement photo, day 2" })).toBeVisible() // still shared
      await expect(tile).toHaveCount(count)
      await friend.goto("/friends")
      await expect(card.getByRole("img", { name: "Ana's Movement photo" })).toBeVisible()
      await expect(card.getByRole("img", { name: "Ana's Workout photo" })).toHaveCount(count)
      await expect(row(friend, "Ana")).toHaveAccessibleName("Ana: 3 of 8 done. Open the day")
      await expect(row(friend, "Ana").locator('[data-frame="photo"]')).toHaveCount(1 + count)
    }
    await seen(1)
    const src = (await card.getByRole("img", { name: "Ana's Workout photo" }).getAttribute("src"))!
    const original = src.replace("&size=medium", "")
    const answers = () => Promise.all([original, `${original}&size=small`, src].map(async (url) => (await friend.request.get(url)).status()))
    expect(await answers()).toEqual([200, 200, 200])

    await page.goto("/friends/photos")
    await page.getByRole("button", { name: "Your Workout photo, day 2" }).click()
    const viewer = page.getByRole("dialog", { name: "Your Workout" })
    await viewer.getByRole("radio", { name: "Only you" }).click()
    await expect(viewer.getByRole("status")).toHaveText("Saved. Only you can see this photo now.", SAVED)
    expect(await answers()).toEqual([404, 404, 404])
    expect((await page.request.get(original)).status()).toBe(200) // Ana still sees it herself
    await seen(0)

    await viewer.getByRole("radio", { name: "Dawn Patrol" }).click()
    await expect(viewer.getByRole("status")).toHaveText("Saved. Your squad can see this photo now.", SAVED)
    expect(await answers()).toEqual([200, 200, 200])
    await seen(1)
  } finally {
    await context.close()
  }
})

test("a delayed sharing save only changes the photo that was edited", async ({ page }) => {
  test.setTimeout(90_000)
  await open(page, [{ name: "Ben", past: [8], today: 2 }])
  await page.goto("/friends/photos")
  const first = page.getByRole("button", { name: "Your Workout photo, day 2" })
  await first.click()
  const workout = page.getByRole("dialog", { name: "Your Workout" })
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  await page.route("**/friends/photos", async (route) => {
    if (route.request().method() === "POST") await held
    await route.continue()
  })
  const saving = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/friends/photos")
  const movement = page.getByRole("dialog", { name: "Your Movement" })
  try {
    await workout.getByRole("radio", { name: "Only you" }).click()
    await saving
    await workout.getByRole("button", { name: "Close photo" }).click()
    await expect(workout).toBeHidden()
    await page.getByRole("button", { name: "Your Movement photo, day 2" }).click()
    await expect(movement.getByRole("radio", { name: "Dawn Patrol" })).toBeChecked()
  } finally {
    release()
  }
  // Wait for the server's new wall, including the removal of the first photo.
  await expect(page.locator('#wall img[alt="Your Workout photo, day 2"]')).toHaveCount(0, SAVED)
  await expect(movement.getByRole("radio", { name: "Dawn Patrol" })).toBeChecked()
  await expect(movement.getByRole("radio", { name: "Only you" })).not.toBeChecked()
})
