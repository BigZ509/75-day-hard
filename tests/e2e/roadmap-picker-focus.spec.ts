import { expect, test } from "@playwright/test"

import { signInThroughUi, testEmail } from "./support/auth"
import { contrastOf } from "./support/phone-rules"
import { seedReadyChallenge } from "./support/seed"

/** T-113 (R11): the picker's own fields show keyboard focus as clearly as the rest of the app (at least 3:1). */
test.use({ storageState: { cookies: [], origins: [] } })

test("the time zone field in the roadmap picker has a clearly visible focus ring", async ({ page }) => {
  const email = testEmail("picker-focus")
  await signInThroughUi(page, email, "Riley", "/profile")
  await seedReadyChallenge(email, "Focus squad")
  await page.goto("/today")
  await page.getByRole("button", { name: "Choose a roadmap" }).click()
  const picker = page.getByRole("dialog", { name: "Choose a roadmap" })
  await picker.getByRole("group", { name: "Starter roadmaps" }).getByRole("radio").first().check()
  const zone = picker.getByLabel("Time zone")
  await picker.getByLabel("Start date").focus()
  for (let i = 0; i < 8 && !(await zone.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab")
  await expect(zone).toBeFocused()
  await zone.evaluate(async (select) => {
    await Promise.all(select.getAnimations().map((a) => a.finished.catch(() => undefined)))
    const probe = document.createElement("span") // the ring's color, next to the field, on the same background
    probe.id = "ring-probe"
    probe.style.color = getComputedStyle(select).getPropertyValue("--tw-ring-color")
    select.parentElement!.append(probe)
  })
  expect(await zone.evaluate((select) => select.matches(":focus-visible") && getComputedStyle(select).boxShadow)).toMatch(/ 0px 0px 0px (3|5)px/)
  expect((await contrastOf(page, "#ring-probe"))[0].ratio, "ring against the sheet").toBeGreaterThanOrEqual(3)
})
