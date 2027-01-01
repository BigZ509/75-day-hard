import { expect, test } from "@playwright/test"

import { expectPhoneRules } from "./support/phone-rules"
import { screenshotPath } from "./support/screenshot-path"
import { latestCode, requestCode, signInThroughUi, testEmail } from "./support/auth"

// Everything here starts signed out (fresh browser), unlike the route tests.
test.use({ storageState: { cookies: [], origins: [] } })

const SHOTS = screenshotPath("docs/screenshots/m1")
const TABS = ["/today", "/friends", "/rankings", "/journey", "/profile"]

test("every app tab sends a signed-out visitor to sign-in, remembering where they were going (D-018)", async ({ page }) => {
  for (const tab of TABS) {
    await page.goto(tab)
    await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(tab)}`)
  }
  await page.goto("/playground") // the public component showcase
  await expect(page).toHaveURL("/playground")
})

test("a new person signs in with an emailed code, names themselves and lands where they were going", async ({ page }, info) => {
  const email = testEmail("newbie")
  await page.goto(`/sign-in?next=${encodeURIComponent("/friends")}`)
  await expectPhoneRules(page)
  await page.screenshot({ path: `${SHOTS}/sign-in-email-${info.project.name}.png` })

  const requestedAt = await requestCode(page, email)
  await expectPhoneRules(page)
  await page.screenshot({ path: `${SHOTS}/sign-in-code-${info.project.name}.png` })

  // A wrong code is refused with a readable message; the right one gets in.
  await page.getByLabel("6-digit code").fill("000000")
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page.getByRole("alert").filter({ hasText: "wrong or has expired" })).toBeVisible()
  await expectPhoneRules(page)
  await page.screenshot({ path: `${SHOTS}/sign-in-error-${info.project.name}.png` })

  await page.getByLabel("6-digit code").fill(await latestCode(email, requestedAt))
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Welcome to LOCKED75" })).toBeVisible()
  await expectPhoneRules(page)
  await page.screenshot({ path: `${SHOTS}/welcome-${info.project.name}.png` })

  await page.getByLabel("Your name").fill("Riley")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page).toHaveURL("/friends")
})

test("sign-in never sends people to another site, whatever ?next says", async ({ page }) => {
  await signInThroughUi(page, testEmail("redirect"), "Casey", "/today")
  // Covers what the deferred safeNext unit exercise would: other sites, other schemes, and an empty value.
  const evil = ["https://evil.example/steal", "//evil.example", "/\\evil.example", "/a/..//evil.example/steal", "/a/%2e%2e//evil.example", "javascript:alert(1)", ""]
  for (const next of evil) {
    await page.goto(`/sign-in?next=${encodeURIComponent(next)}`)
    await expect(page, next).toHaveURL("/today") // signed in: /sign-in forwards, but only within the site
    await page.goto(`/welcome?next=${encodeURIComponent(next)}`) // already named: welcome forwards too (review R1)
    await expect(page, next).toHaveURL("/today")
  }
  // Legitimate destinations arrive whole: query, a second "?" inside a value, and #fragment (review R5).
  for (const next of ["/friends?tab=x#top", "/friends?return=/foo?x=1", "/journey#day-18"]) {
    await page.goto(`/sign-in?next=${encodeURIComponent(next)}`)
    await expect(page, next).toHaveURL(next)
  }
})

test("a saved name stays in the field and after a reload (review R4)", async ({ page }) => {
  await signInThroughUi(page, testEmail("renamer"), "Alex", "/profile")
  const field = page.getByLabel("Your name")
  await page.getByRole("button", { name: "Edit name" }).click() // the form lives in a drawer (T-105, D6)
  await expect(field).toHaveValue("Alex")
  await expectPhoneRules(page)
  await field.fill("Alexandra")
  await page.getByRole("button", { name: "Save name" }).click()
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible()
  await expect(field).toHaveValue("Alexandra")
  await page.reload()
  await expect(page.getByRole("region", { name: "Your profile" }).getByRole("heading", { name: "Alexandra" })).toBeVisible()
  await page.getByRole("button", { name: "Edit name" }).click()
  await expect(page.getByLabel("Your name")).toHaveValue("Alexandra")
})

test("signing out ends the session: the tabs ask for sign-in again", async ({ page }) => {
  await signInThroughUi(page, testEmail("leaver"), "Jordan", "/profile")
  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
  await page.goto("/today")
  await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent("/today")}`)
})
