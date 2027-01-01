import { expect, test } from "@playwright/test"

import { seedHistory } from "../support/history"
import { admin } from "./support/admin"
import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { screenshotPath } from "./support/screenshot-path"
import { seedReadyChallenge } from "./support/seed"
import { uploadSeededPhotos, withoutLiveUpdates } from "./support/story"

/** T-113 (R8): someone who joined on day 60 is measured against their own 16 days, not against 75. */
test.use({ storageState: { cookies: [], origins: [] } })

test("after day 75, Journey counts a late joiner's perfect days out of their own days", async ({ page }, info) => {
  test.setTimeout(120_000)
  await withoutLiveUpdates(page)
  const [email, leadEmail] = [testEmail("late"), testEmail("late-lead")]
  await signInThroughUi(page, email, "Ana", "/profile")
  const { data: lead, error } = await admin.auth.admin.createUser({ email: leadEmail, email_confirm: true })
  if (error) throw error
  await admin.from("profiles").update({ handle: "Ben" }).eq("user_id", lead.user.id)
  const { challengeId } = await seedReadyChallenge(leadEmail, "Dawn Patrol")
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email }) // the way to a user's id by email
  if (link.error) throw link.error
  seedHistory({
    challengeId,
    adminId: lead.user.id,
    people: [{ id: lead.user.id, done: Array.from({ length: 76 }, () => 0) }, { id: link.data.user.id, done: [...Array.from({ length: 16 }, () => 8), 0] }],
  })
  await uploadSeededPhotos(challengeId)

  await page.goto("/journey")
  await expect(page.getByRole("region", { name: "Journey summary" }).getByText("16 of 16 perfect days", { exact: true })).toBeVisible()
  const recap = page.getByRole("region", { name: "Your 75 days" })
  await expect(recap.locator("dl > div").filter({ hasText: "Perfect days" }).locator("dd")).toHaveText("16 of 16")
  await expect(recap.locator("dl > div").filter({ hasText: "Check-ins" }).locator("dd")).toHaveText("0 of 2") // days 60 and 75
  await expect(recap).not.toContainText("of 75")
  await expectPhoneRules(page)
  await page.screenshot({ path: screenshotPath(`docs/screenshots/t113/day-75-recap-late-joiner-${info.project.name}.png`) })
})
