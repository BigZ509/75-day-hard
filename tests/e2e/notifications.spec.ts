import { expect, test, type Page } from "@playwright/test"

import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { installFakePushSubscription, permissionRequests } from "./support/push-mock"
import { screenshotPath } from "./support/screenshot-path"

/** A fresh account per test, so push state never leaks between tests or projects running in parallel. */
async function freshMemberOnProfile(page: Page, name: string) {
  await installFakePushSubscription(page)
  await signInThroughUi(page, testEmail(name), "Push Tester", "/profile")
  await expect(page.getByRole("heading", { name: "Push notifications" })).toBeVisible()
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const status = (page: Page, text: string) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible()

async function turnOn(page: Page, label = "Turn on push notifications") {
  await button(page, label).click()
  await status(page, "Push notifications are on.")
  await expect(button(page, "Turn off")).toBeVisible()
}

test.describe("push settings", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test("profile shows push off with explicit controls and never prompts on page load", async ({ page }, info) => {
    test.setTimeout(120_000)
    await freshMemberOnProfile(page, "t06-off")
    await expect(button(page, "Turn on push notifications")).toBeEnabled()
    await expect(button(page, "Pause push")).toHaveCount(0)
    expect(await permissionRequests(page)).toBe(0)
    await expectPhoneRules(page)
    // The push card sits below the profile and squad cards on narrow phones: put its top at the top of the frame.
    await page.getByRole("heading", { name: "Push notifications" }).evaluate((heading) => heading.closest("[data-slot=card]")?.scrollIntoView({ block: "start" }) ?? heading.scrollIntoView({ block: "start" }))
    await page.screenshot({ path: screenshotPath(`docs/screenshots/t06-push-profile-${info.project.name}.png`) })
  })

  test("turning push on, pausing, turning off and back on are stored on the server", async ({ page }, info) => {
    test.setTimeout(120_000)
    await freshMemberOnProfile(page, "t06-toggle")
    await turnOn(page)
    expect(await permissionRequests(page)).toBe(1)
    await expect(page.getByRole("list", { name: "Devices receiving push" }).getByRole("listitem")).toHaveCount(1)
    // The enabled state has the widest rows (buttons, quiet hours, device list): phone rules apply here too.
    await expectPhoneRules(page)
    await page.getByRole("heading", { name: "Push notifications" }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: screenshotPath(`docs/screenshots/t06-push-profile-on-${info.project.name}.png`), fullPage: true })

    await page.reload()
    await expect(button(page, "Turn off")).toBeVisible()

    await button(page, "Pause push").click()
    await status(page, "Push paused.")
    await page.reload()
    await button(page, "Resume push").click()
    await status(page, "Push resumed.")
    await expect(button(page, "Pause push")).toBeVisible()

    await button(page, "Turn off").click()
    await status(page, "Push turned off.")
    await page.reload()
    await expect(button(page, "Turn on push notifications")).toBeVisible()

    // Off-to-on: the server must store enabled=true again, and a reload shows it.
    await turnOn(page)
    await page.reload()
    await expect(button(page, "Turn off")).toBeVisible()
  })

  test("quiet hours can be saved and turned off, and the last removed device can be added back", async ({ page }) => {
    test.setTimeout(120_000)
    await freshMemberOnProfile(page, "t06-quiet")
    await turnOn(page)
    await expect(page.getByText("Quiet hours are off.")).toBeVisible()
    // The suggested 22:00-07:00 is only a suggestion until saved.
    await expect(page.getByText("Not saved yet: quiet hours apply only after you save them.")).toBeVisible()

    await button(page, "Save quiet hours").click()
    await status(page, "Notification settings saved.")
    await page.reload()
    await expect(page.getByText(/^Quiet hours: 22:00–07:00 \(/)).toBeVisible()
    await expect(page.getByText("Not saved yet: quiet hours apply only after you save them.")).toHaveCount(0)

    await button(page, "Turn off quiet hours").click()
    await status(page, "Quiet hours turned off.")
    // Before any reload: the saved "off" must not sit beside a "Not saved yet" notice.
    await expect(page.getByText("Quiet hours are off.")).toBeVisible()
    await expect(page.getByText("Not saved yet: quiet hours apply only after you save them.")).toHaveCount(0)

    // Equal start and end is a zero-length window: saved, it shows as off.
    await page.getByLabel("Quiet hours start").fill("09:00")
    await page.getByLabel("Quiet hours end").fill("09:00")
    await expect(page.getByText("Not saved yet: quiet hours apply only after you save them.")).toHaveCount(0)
    await button(page, "Save quiet hours").click()
    await status(page, "Notification settings saved.")
    await page.reload()
    await expect(page.getByText("Quiet hours are off.")).toBeVisible()
    await expect(button(page, "Turn off quiet hours")).toHaveCount(0)
    await page.reload()
    await expect(page.getByText("Quiet hours are off.")).toBeVisible()

    // After the reloads the fake browser holds no subscription, so this removes only the server row.
    await button(page, "Remove device").click()
    await status(page, "Device removed.")
    await expect(page.getByText("No device receives push right now.")).toBeVisible()
    await expectPhoneRules(page)
    await turnOn(page, "Add this device")
    await expect(page.getByRole("list", { name: "Devices receiving push" }).getByRole("listitem")).toHaveCount(1)
  })
})

test("service worker is served as public JavaScript without an auth redirect", async ({ playwright, baseURL }) => {
  // A fresh context with no cookies and redirects off: a sign-in redirect would surface as a 307, not be followed to 200.
  const signedOut = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  const response = await signedOut.get("/sw.js", { maxRedirects: 0 })
  expect((await signedOut.storageState()).cookies).toEqual([])
  expect(response.headers()["location"]).toBeUndefined()
  expect(response.status()).toBe(200)
  expect(response.headers()["content-type"]).toContain("application/javascript")
  expect(response.headers()["cache-control"]).toContain("no-store")
  expect(await response.text()).toContain("notificationclick")
  await signedOut.dispose()
})

test("Friends inbox remains available beside push controls", async ({ page }) => {
  await page.goto("/friends")
  await expectPhoneRules(page)
  await page.screenshot({ path: screenshotPath(`docs/screenshots/t06-push-friends-inbox-${test.info().project.name}.png`) })
})
