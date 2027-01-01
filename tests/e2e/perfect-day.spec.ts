import { expect, test, type Page, type Request } from "@playwright/test"

import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { finishToday, seedStory } from "./support/story"

/** T-110, criterion 40: the moment opens once, when the server accepts the day's last task. */
test.use({ storageState: { cookies: [], origins: [] } })

/** Seven of eight done today, after one perfect day; the last one is Personal growth. */
async function almostPerfect(page: Page) {
  const email = testEmail("perfect")
  await signInThroughUi(page, email, "Sam", "/profile")
  const story = await seedStory(email, { past: [8], today: 7 }, [{ name: "Ben", past: [8], today: 2 }])
  await page.goto("/today")
  return story
}
async function finishLastTask(page: Page) {
  await page.getByRole("button", { name: /^Personal growth/ }).click()
  const sheet = page.getByRole("dialog", { name: "Personal growth" })
  await sheet.getByLabel(/minutes/i).fill("30")
  await sheet.getByLabel("What you worked on").fill("Practised chords")
  await sheet.locator('button[type="submit"]').first().click()
}
const moment = (page: Page) => page.getByRole("dialog", { name: "Perfect day" })

test("opens for the last task, closes with Enter, and never comes back on a reload", async ({ page }) => {
  test.setTimeout(120_000)
  await almostPerfect(page)
  await expect(moment(page)).toHaveCount(0)
  await finishLastTask(page)
  await expect(moment(page)).toContainText("Day 2, all 8 done, 100 XP")
  await expect(moment(page)).toContainText("2-day streak, provisional")
  await expectPhoneRules(page)
  await page.keyboard.press("Enter")
  await expect(moment(page)).toHaveCount(0)

  await page.reload()
  await page.waitForLoadState("networkidle")
  await expect(moment(page)).toHaveCount(0)
})

test("opens once when the last task is accepted by the offline retry, and any tap closes it", async ({ page }) => {
  test.setTimeout(120_000)
  await almostPerfect(page)
  await page.getByRole("button", { name: /^Your Workout photo/ }).click()
  const close = page.getByRole("button", { name: "Close photo" })
  await expect(close).toBeVisible()
  await page.context().setOffline(true)
  await close.click()
  await expect(page.getByRole("button", { name: /^Your Workout photo/ })).toBeFocused()
  await finishLastTask(page)
  await expect(page.getByText(/^Pending/).first()).toBeVisible()
  await expect(moment(page)).toHaveCount(0) // nothing is done until the server accepts it
  await page.context().setOffline(false)
  await expect(moment(page)).toBeVisible({ timeout: 20_000 })
  await page.mouse.click(20, 20)
  await expect(moment(page)).toHaveCount(0)
})

test("losing the connection during a live update keeps Today usable offline", async ({ page }) => {
  test.setTimeout(60_000)
  const { challengeId, friendIds } = await almostPerfect(page)
  await expect(page.locator('[data-live="ready"]')).toBeAttached({ timeout: 15_000 })
  const growth = page.getByRole("button", { name: /^Personal growth/ })
  await expect(growth).toBeVisible()

  const friends = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Friends/ })
  const unread = Number((await friends.getAttribute("aria-label"))?.match(/\d+/)?.[0] ?? 0)

  // Lose the connection after a squad update starts refreshing Today. Ignore tab prefetches.
  let interrupted: Request | undefined
  await page.route(/\/today(?:\?|$)/, async (route) => {
    const headers = route.request().headers()
    if (interrupted || headers["next-router-prefetch"] || (!headers.rsc && !headers["next-action"])) return route.fallback()
    interrupted = route.request()
    await page.context().setOffline(true)
    await route.abort("internetdisconnected")
  })
  const failed = page.waitForEvent("requestfailed", (request) => request === interrupted)
  await finishToday(challengeId, friendIds[0], "reading")
  expect((await failed).failure()?.errorText).toContain("ERR_INTERNET_DISCONNECTED")
  await expect(growth).toBeVisible()
  await growth.click({ timeout: 5000 })
  await expect(page.getByLabel("What you worked on")).toBeVisible()
  await page.context().setOffline(false)
  await page.getByRole("button", { name: "Close Personal growth" }).click()
  await expect(friends).toHaveAccessibleName(`Friends, ${unread + 1} unread`, { timeout: 15_000 })
})
