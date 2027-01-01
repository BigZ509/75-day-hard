import { expect, test } from "@playwright/test"

import { admin } from "./support/admin"
import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { screenshotPath } from "./support/screenshot-path"
import { seedStory, withoutLiveUpdates } from "./support/story"

/** T-109: a finished week becomes a shared moment. */
test.use({ storageState: { cookies: [], origins: [] } })

test("the first day of a new week links from Today to last week's recap on Ranks", async ({ page }, info) => {
  test.setTimeout(120_000)
  await withoutLiveUpdates(page)
  const email = testEmail("recap")
  await signInThroughUi(page, email, "Ana", "/profile")
  // Seven days are over: today is day 8, the first of week 2. Ana missed one day; Eli did the least.
  const { groupId, friendIds } = await seedStory(email, { past: [8, 8, 8, 5, 8, 8, 8], today: 1 }, [
    { name: "Ben", past: [8, 8, 8, 8, 8, 8, 8] },
    { name: "Chloe", past: [6, 8, 4, 8, 7, 3, 8] },
    { name: "Eli", past: [1, 0, 2, 0, 0, 3, 1] },
  ])
  const { data: loved } = await admin.from("activity_events").select("id").eq("group_id", groupId).eq("actor_id", friendIds[1]).eq("type", "task_completed").eq("payload->>slot_id", "workout").eq("payload->>day", "4").single()
  const reacted = await admin.from("feed_reactions").insert(friendIds.filter((id) => id !== friendIds[1]).map((user_id) => ({ event_id: loved!.id, user_id, reaction: "fire" })))
  if (reacted.error) throw reacted.error

  await page.goto("/today")
  const row = page.getByRole("link", { name: /^Week 1 recap/ })
  const lastTask = page.getByRole("list", { name: "Today's tasks" }).getByRole("listitem").last()
  expect((await row.boundingBox())!.y, "below the tasks").toBeGreaterThan((await lastTask.boundingBox())!.y)
  // The week's most loved photo leads the row (T-110, criterion 51), as a small copy.
  await expect(row).toContainText("Most loved photo: Chloe's Workout, day 4 · 2 reactions")
  await expect(row.locator("img")).toHaveAttribute("src", /&size=small$/)
  await expectPhoneRules(page)
  await row.scrollIntoViewIfNeeded()
  await expect.poll(() => row.locator("img").evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await page.screenshot({ path: screenshotPath(`docs/screenshots/t109/today-recap-row-${info.project.name}.png`) })
  await row.click()

  await expect(page).toHaveURL("/rankings?week=1")
  const recap = page.getByRole("region", { name: "Week 1 recap" })
  await expect(page.locator("main > div > :nth-child(2)")).toHaveAttribute("aria-labelledby", "recap-heading") // it opens the page
  await expect(recap.getByText("Provisional", { exact: true })).toBeVisible() // day 7 closed less than 24 hours ago
  await expect(recap.getByText("16 of 28 perfect days", { exact: true })).toBeVisible()
  await expect(recap.getByText("160 of 224 tasks done", { exact: true })).toBeVisible()
  await expect(recap.getByText("Ben finished first", { exact: true })).toBeVisible()
  await expect(recap.getByText("You had 6 perfect days", { exact: true })).toBeVisible()
  await expect(recap.getByText("Chloe's Workout, day 4 · 2 reactions")).toBeVisible()
  await expect(recap).not.toContainText(/Eli|missed|behind|XP/)
  await expect(recap.getByText("Week 2 starts fresh for everyone.")).toBeVisible()
  const photo = recap.getByRole("img", { name: "Chloe's Workout photo, day 4" })
  await expect.poll(() => photo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expectPhoneRules(page)
  await page.screenshot({ path: screenshotPath(`docs/screenshots/t109/recap-${info.project.name}.png`) })

  // The week in progress has no recap.
  await page.getByRole("link", { name: "Week 2", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Week 2 (this week)" })).toBeVisible()
  await expect(page.getByRole("region", { name: /recap/ })).toHaveCount(0)
})
