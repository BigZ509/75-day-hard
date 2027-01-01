import { expect, test, type Page, type TestInfo } from "@playwright/test"

import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { screenshotPath } from "./support/screenshot-path"
import { seedStory, withoutLiveUpdates } from "./support/story"

/** T-107: the Friends feed shows people and their good moments, not one row per task. */
test.use({ storageState: { cookies: [], origins: [] } })

async function openStory(page: Page, prefix: string) {
  const email = testEmail(prefix)
  await withoutLiveUpdates(page)
  await signInThroughUi(page, email, "Ana", "/profile")
  await seedStory(email, { past: [8, 7, 8], today: 2 }, [
    { name: "Ben", past: [8, 8, 8], today: 5 },
    { name: "Chloe", past: [3, 0, 6], today: 1 },
    { name: "Dev", past: [8, 6, 8], today: 3, shares: false },
    { name: "Eli", past: [1, 8, 4] },
  ])
  await page.goto("/friends")
  return page.getByRole("list", { name: "Squad activity" })
}
const shot = (page: Page, info: TestInfo, name: string) => page.screenshot({ path: screenshotPath(`docs/screenshots/t107/${name}-${info.project.name}.png`) })
const card = (page: Page, text: string) => page.locator('ol[aria-label="Squad activity"] > li').filter({ has: page.getByText(text, { exact: true }) })

test("groups a person's day into one card with large photos, and expands to the tasks", async ({ page }, info) => {
  test.setTimeout(90_000)
  const feed = await openStory(page, "feed-group")
  const ben = card(page, "Ben completed 5 tasks").first() // today; earlier days have their own cards
  await expect(ben.getByText("+65 XP", { exact: true })).toBeVisible()
  await expect(ben.getByRole("list", { name: "Finished tasks" }).getByRole("listitem")).toHaveText(["Hydration", "Reading", "Nutrition", "Movement", "Workout"])
  await expect(page.getByText("Ben completed Workout", { exact: true })).toHaveCount(0) // no row per task any more

  // Photos are big enough to enjoy, load through /api/photo, and each has its reactions on it, one tap away.
  const workout = ben.getByRole("img", { name: "Ben's Workout photo" })
  await workout.scrollIntoViewIfNeeded()
  await expect.poll(() => workout.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  expect((await workout.boundingBox())!.width).toBeGreaterThan(130)
  expect(await workout.getAttribute("src")).toMatch(/^\/api\/photo\?path=[^&]+&size=medium$/)
  const onPhoto = ben.getByRole("group", { name: "Reactions: Ben's Workout" })
  await expect(onPhoto.getByRole("button", { name: "Fire" })).toBeHidden()
  await onPhoto.getByRole("button", { name: "React", exact: true }).click()
  for (const name of ["Clap", "Strong", "Fire", "Heart"]) await expect(onPhoto.getByRole("button", { name })).toBeVisible()
  await onPhoto.getByRole("button", { name: "React", exact: true }).click()
  await expectPhoneRules(page)
  await shot(page, info, "friends-group")

  await expect(ben.getByText("Reading", { exact: true }).last()).toBeHidden()
  await ben.getByRole("button", { name: "3 more tasks" }).click()
  await expect(ben.getByRole("list", { name: "Tasks", exact: true }).getByText("Reading", { exact: true })).toBeVisible()
  await expect(ben.getByRole("group", { name: "Reactions: Ben's Reading" })).toBeVisible()
  await expectPhoneRules(page)
  await shot(page, info, "friends-group-open")

  // Dev keeps photos private: the tasks count, the photos don't appear, and nothing says there was one.
  await expect(card(page, "Dev completed 3 tasks").first().getByRole("img")).toHaveCount(0)
  // Good news keeps its own cards, and a closed day never leads the perfect days of the same midnight.
  const lines = await feed.locator(":scope > li").allInnerTexts()
  const at = (text: string) => lines.findIndex((line) => line.includes(text))
  expect(at("Ben had a perfect day")).toBeGreaterThanOrEqual(0)
  expect(at("Day 3 closed")).toBeGreaterThan(Math.max(at("Ben had a perfect day"), at("You had a perfect day"), at("Dev had a perfect day")))
  await expect(card(page, "Day 3 closed").getByRole("button")).toHaveCount(0) // no reactions on misses
  await expect(card(page, "Day 3 closed")).toContainText("3 of 5 had a perfect day")
  await card(page, "Day 3 closed").scrollIntoViewIfNeeded()
  await shot(page, info, "friends-closing")
})

test("older activity loads on request, in whole days, with nothing skipped or repeated", async ({ page }) => {
  test.setTimeout(90_000)
  await openStory(page, "feed-older")
  const tasks = () => page.locator('ol[aria-label="Squad activity"] ul[aria-label="Finished tasks"] > li').count()
  const before = await tasks()
  await expect(page.getByText("You started the squad", { exact: true })).toHaveCount(0) // the very first event
  await page.getByRole("link", { name: "Show older activity" }).click()
  await expect(page).toHaveURL(/\/friends\?past=[-\d]+T[\d:.]+Z$/) // from the oldest day on screen (T-113)
  await expect(page.getByText("You started the squad", { exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: "Show older activity" })).toHaveCount(0) // that was all of it
  expect(await tasks()).toBeGreaterThan(before)
  // Every finished task exactly once: 91 on past days and 11 today, except the two one-task days (Eli's day 1, Chloe
  // today), whose cards have no icon list.
  const all = 91 + 11 - 2
  expect(await tasks()).toBe(all)
  await page.reload()
  expect(await tasks()).toBe(all)
})

test("reactions and comments work on a photo in a group and on a perfect day", async ({ page }) => {
  test.setTimeout(90_000)
  await openStory(page, "feed-react")
  // On the photo: the four open from one button, which then shows the reaction, its count, and that it's yours.
  const onPhoto = page.getByRole("group", { name: "Reactions: Ben's Workout" }).first()
  await onPhoto.getByRole("button", { name: "React", exact: true }).click()
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/friends")
  await onPhoto.getByRole("button", { name: "Fire" }).click()
  const given = onPhoto.getByRole("button", { name: "React. Fire 1, yours" })
  await expect(given).toBeFocused()
  await (await saved).finished() // it shows before the server has it, so a reload could come too early
  await page.reload()
  await given.click()
  await expect(onPhoto.getByRole("button", { name: "Fire, 1" })).toHaveAttribute("aria-pressed", "true")
  await page.keyboard.press("Escape")
  await expect(onPhoto.getByRole("button", { name: "Fire, 1" })).toBeHidden()

  const perfectFire = page.getByRole("group", { name: "Reactions: Ben had a perfect day" }).first().getByRole("button", { name: /^Fire/ })
  const savedToo = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/friends")
  await perfectFire.click()
  await expect(perfectFire).toHaveAccessibleName("Fire, 1")
  await (await savedToo).finished() // as above: shown at once, saved a moment later
  await page.reload()
  await expect(perfectFire).toHaveAttribute("aria-pressed", "true")
  const perfect = page.getByRole("group", { name: "Reactions: Ben had a perfect day" }).first()
  await perfect.getByRole("button", { name: "Comment" }).click()
  await perfect.getByRole("textbox").fill("Three in a row!")
  await perfect.getByRole("button", { name: "Post" }).click()
  await expect(perfect.getByRole("list", { name: "Comments" }).getByText("Three in a row!")).toBeVisible()
  await expectPhoneRules(page)
})

test("a closed day says how many had a perfect day and what you missed, never what a friend missed (T-113)", async ({ page }, info) => {
  test.setTimeout(90_000)
  await withoutLiveUpdates(page)
  const email = testEmail("feed-closed")
  await signInThroughUi(page, email, "Ana", "/profile")
  const { friendIds } = await seedStory(email, { past: [8, 5, 7, 0] }, [
    { name: "Ben", past: [8, 0, 8, 8] },
    { name: "Chloe", past: [3, 6, 8, 2] },
    { name: "Dev", past: [8, 7, 8, 4] },
    { name: "Eli", past: [1, 2, 4, 6] },
  ])
  await page.goto("/friends")
  await expect(page.getByRole("list", { name: "Squad activity" })).toBeVisible() // the feed itself, not its loading screen
  const older = page.getByRole("link", { name: "Show older activity" })
  while (await older.count()) {
    const href = await older.getAttribute("href")
    await older.click()
    await expect(page.locator(`a[href="${href}"]`)).toHaveCount(0)
  }
  const closed = (day: number) => card(page, `Day ${day} closed`)
  const words = async (day: number) => (await closed(day).locator("p").allInnerTexts()).join("\n").replace(/^Unread:\s*/, "")
  // Some had a perfect day, Ana too: nothing about her.
  expect(await words(1)).toMatch(/^Day 1 closed\n3 of 5 had a perfect day · .+$/)
  // Nobody did: that isn't said. Only Ana's own misses are there.
  expect(await words(2)).toMatch(/^Day 2 closed\n[^\n]+\nYou didn't get to Career \/ skill, Personal growth and Reflection\. Each day is a fresh start\.$/)
  expect(await words(2)).not.toMatch(/perfect/)
  expect(await words(3)).toMatch(/^Day 3 closed\n3 of 5 had a perfect day · .+\nYou didn't get to Personal growth\. Each day is a fresh start\.$/)
  expect(await words(4)).toMatch(/^Day 4 closed\n1 of 5 had a perfect day · .+\nYou didn't get to your tasks\. Each day is a fresh start\.$/)
  for (const day of [1, 2, 3, 4]) expect(await words(day)).not.toMatch(/Ben|Chloe|Dev|Eli|missed/i)
  await expectPhoneRules(page)
  for (const [day, name] of [[1, "some-perfect"], [2, "nobody-perfect"], [3, "own-misses"], [4, "own-whole-day"]] as const) {
    await closed(day).evaluate((el) => el.scrollIntoView({ block: "center" }))
    await expect.poll(() => page.locator("main img").evaluateAll((imgs) => imgs.every((img) => img.getBoundingClientRect().top > innerHeight || img.getBoundingClientRect().bottom < 0 || (img as HTMLImageElement).naturalWidth > 0))).toBe(true)
    await page.screenshot({ path: screenshotPath(`docs/screenshots/t113/day-closed-${name}-${info.project.name}.png`) })
  }

  // What the server sends has no list of who missed what, in any form.
  const sent = await (await page.request.get(page.url())).text()
  expect(sent).toContain("Day 2 closed")
  expect(sent).not.toMatch(/personal_growth|\\?"slots\\?"|\\?"members\\?"/)
  for (const id of friendIds) expect(sent).not.toMatch(new RegExp(`user_id\\\\?":\\\\?"${id}`))
})
