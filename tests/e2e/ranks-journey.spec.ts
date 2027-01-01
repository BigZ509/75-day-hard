import { expect, test } from "@playwright/test"

import { admin } from "./support/admin"
import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { seedStory } from "./support/story"

/** T-110: XP per day in Ranks, and the member's own 75 days on Journey. */
test.use({ storageState: { cookies: [], origins: [] } })

test("Ranks shows XP per day beside the total, shared places and avatars, and says nothing about gaps", async ({ page }) => {
  test.setTimeout(120_000)
  const email = testEmail("ranks")
  const longName = "Christopher-James Montgomery-L" // 30 characters, the longest allowed
  await signInThroughUi(page, email, "Sam", "/profile")
  // Nine days are over: today is day 10, the third day of week 2.
  const { friendIds } = await seedStory(email, { past: [8, 8, 8, 8, 8, 8, 8, 8, 2], today: 8 }, [
    { name: longName, past: [8, 8, 8, 8, 8, 8, 8, 8, 2], today: 8 },
    { name: "Omar", past: [8, 3, 0, 1, 2, 8, 8, 0, 4], today: 1 },
  ])
  const avatar = await admin.from("profiles").update({ avatar: "kettlebell" }).eq("user_id", friendIds[1])
  if (avatar.error) throw avatar.error

  await page.goto("/rankings")
  await expect(page.getByRole("heading", { name: "Week 2 (this week)" })).toBeVisible()
  const rows = page.getByRole("list", { name: "Leaderboard rankings" }).getByRole("listitem")
  await expect(rows).toHaveCount(3)
  const [first, second, last] = [rows.nth(0), rows.nth(1), rows.nth(2)]
  await expect(first).toContainText(longName)
  await expect(second).toContainText("Sam (you)")
  await expect(second).toContainText("Place 1") // a tie shares the place
  await expect(last).toContainText("Place 3")
  await expect(second).toContainText("Day 8, 100 XP, perfect day. Day 9, 35 XP. Day 10, today, 100 XP so far. Day 11, upcoming")
  await expect(second).toContainText("235 XP") // the total, from get_standings
  await expect(second).toContainText("1 perfect day")
  await expect(last).toContainText("Day 8, 0 XP. Day 9, 60 XP")
  await expect(last).not.toContainText("perfect day")
  await expect.poll(() => last.locator('[data-slot="avatar"] img').evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect(page.getByRole("main")).not.toContainText(/behind|to catch|gap/i)
  await expectPhoneRules(page)

  // A finished week without a loved photo has no picture area at all.
  await page.getByRole("link", { name: "Week 1", exact: true }).click()
  const recap = page.getByRole("region", { name: "Week 1 recap" })
  await expect(recap).toBeVisible()
  await expect(recap.getByRole("img")).toHaveCount(0)
  await expectPhoneRules(page)
})

test("Journey opens a closed day by keyboard, with private photos marked, and gives the focus back", async ({ page }) => {
  test.setTimeout(120_000)
  const email = testEmail("journey")
  await signInThroughUi(page, email, "Mia", "/profile")
  // Yesterday had nothing: no streak is running. Mia keeps her photos to herself.
  await seedStory(email, { past: [8, 5, 8, 0], today: 1, shares: false }, [{ name: "Ben", past: [8, 8, 8, 8] }])
  await page.goto("/journey")
  const summary = page.getByRole("region", { name: "Journey summary" })
  await expect(summary.getByText("Streak starts tonight")).toBeVisible()
  await expect(summary).not.toContainText(/\b0[ -]days?/)

  const calendar = page.getByRole("list", { name: "Challenge calendar" })
  await expect(calendar.getByRole("listitem")).toHaveCount(75)
  for (const name of ["Day 1, perfect day, check-in day", "Day 2, 5 of 8 done", "Day 4, missed", "Day 5, today", "Day 6, upcoming"])
    await expect(calendar.getByRole("listitem", { name, exact: true })).toBeVisible()
  await expect(calendar.getByRole("listitem", { name: "Day 4, missed", exact: true })).toContainText("Missed")
  await expect(calendar.getByRole("button")).toHaveCount(4) // closed days only
  await expect.poll(() => calendar.locator("img").first().evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expectPhoneRules(page)

  const dayTwo = calendar.getByRole("button", { name: "Open day 2" })
  await dayTwo.focus()
  await page.keyboard.press("Enter")
  const sheet = page.getByRole("dialog", { name: "Day 2" })
  await expect(sheet).toBeFocused() // not the day behind it
  await expect(sheet.getByText("5 of 8 done, 65 XP")).toBeVisible()
  await expect(sheet.getByRole("listitem")).toHaveCount(8)
  await expect(sheet.getByText("Not finished")).toHaveCount(3)
  await expect(sheet.getByText("Only you")).toHaveCount(2)
  await expectPhoneRules(page)

  // Opening a private photo from the day sheet opens the shared viewer with audience controls (criteria 37, 46).
  const workoutPhoto = sheet.getByRole("button", { name: "Your Workout photo, Only you" })
  await workoutPhoto.focus()
  await page.keyboard.press("Enter")
  const viewer = page.getByRole("dialog", { name: "Your Workout" })
  await expect(viewer).toBeFocused() // the photo on top, not the day sheet under it
  await expect(viewer.getByRole("link", { name: "View full size" })).toBeVisible()
  await expect(viewer.getByRole("radio", { name: /Only you/ })).toBeChecked()
  await page.keyboard.press("Escape")
  await expect(viewer).toBeHidden()
  await expect(workoutPhoto).toBeFocused()

  // Dismiss the photo as soon as focus lands, before the opening animation finishes.
  const dismissal = await page.evaluateHandle(() => {
    const result = { dispatched: false }
    document.addEventListener("focusin", (event) => {
      const target = event.target as HTMLElement
      if (target.matches('[role="dialog"]')) {
        result.dispatched = true
        target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
      }
    }, { once: true })
    return result
  })
  await page.keyboard.press("Enter")
  await expect.poll(() => dismissal.evaluate((result) => result.dispatched)).toBe(true)
  await expect(workoutPhoto).toBeFocused()
  await expect(viewer).toBeHidden()
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()
  await expect(dayTwo).toBeFocused()
})
