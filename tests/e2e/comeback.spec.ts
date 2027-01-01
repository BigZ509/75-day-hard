import { expect, test, type Page } from "@playwright/test"

import { closePastDaysFor } from "./support/admin"
import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { screenshotPath } from "./support/screenshot-path"
import { seedReadyChallenge } from "./support/seed"

/** T-106: one missed day no longer looks like losing everything. */
test.use({ storageState: { cookies: [], origins: [] } })

async function memberWithPast(page: Page, name: string, done: number[]) {
  const email = testEmail(name.toLowerCase())
  await signInThroughUi(page, email, name, "/profile")
  await seedReadyChallenge(email, "Comeback squad")
  closePastDaysFor(email, done)
  await page.goto("/today")
  return page.getByRole("region", { name: "Challenge progress" })
}

test("after a miss, Today keeps what stands and looks forward; Journey shows the same count", async ({ page }, info) => {
  // 17 closed days, two of them missed, the last one yesterday: no streak left.
  const card = await memberWithPast(page, "Mia", [8, 8, 8, 8, 6, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 7])
  await expect(card.getByText("Day 18 of 75")).toBeVisible()
  await expect(card.getByText("15 of 17 perfect days. Finish today to start a new streak.")).toBeVisible()
  await expect(card).not.toContainText(/lost|failed|broke/i)
  await expectPhoneRules(page)
  await page.screenshot({ path: screenshotPath(`docs/screenshots/t106/today-comeback-${info.project.name}.png`) })

  await page.goto("/journey")
  await expect(page.getByRole("region", { name: "Journey summary" }).getByText("15 of 17 perfect days", { exact: true })).toBeVisible()
  await expectPhoneRules(page)
  await page.screenshot({ path: screenshotPath(`docs/screenshots/t106/journey-comeback-${info.project.name}.png`) })
})

test("below half perfect, the count is finished tasks, never a discouraging ratio", async ({ page }) => {
  const card = await memberWithPast(page, "Noah", [8, 8, 5, 5, 5, 5])
  await expect(card.getByText("36 tasks done so far. Finish today to start a new streak.")).toBeVisible()
  await expect(card).not.toContainText("2 of 6")
})
