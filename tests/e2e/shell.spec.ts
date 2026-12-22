import { expect, test } from "@playwright/test"

import { contrastOf, expectPhoneRules } from "./support/phone-rules"
import { screenshotPath } from "./support/screenshot-path"

const ROUTES = ["/today", "/friends", "/rankings", "/journey", "/profile", "/playground"] as const
const SCREENSHOT_ROUTES = new Set<string>(ROUTES) // every route (review T-001 R3)
const SCREENSHOT_DIR = screenshotPath("docs/screenshots/m1")


for (const route of ROUTES) {
  test(`${route} fits the phone, has 44px targets and the right theme`, async ({ page, baseURL }, testInfo) => {
    // Every request must stay on our own server: no third-party avatars, fonts or trackers (privacy).
    const origin = `${new URL(baseURL ?? "http://127.0.0.1:3100").origin}/`
    const outside: string[] = []
    page.on("request", (request) => {
      if (!request.url().startsWith(origin) && !request.url().startsWith("data:")) outside.push(request.url())
    })
    await page.goto(route)
    await page.waitForLoadState("networkidle")
    // Let Recharts finish its draw-in animation so the screenshot is stable.
    if (route === "/playground") await page.waitForTimeout(1600)

    await expectPhoneRules(page)
    expect(outside, "requests to other servers").toEqual([])

    const scheme = testInfo.project.use.colorScheme
    await expect(page.locator("html")).toHaveClass(scheme === "dark" ? /\bdark\b/ : /\blight\b/)

    if (SCREENSHOT_ROUTES.has(route)) {
      // Real phone views (top of the screen, then scrolled to the end), not a full-page capture: a full-page
      // capture paints the fixed tab bar where the first viewport ended, which a phone never shows.
      const base = `${SCREENSHOT_DIR}/${route.slice(1)}-${testInfo.project.name}`
      await page.screenshot({ path: `${base}-top.png` })
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.screenshot({ path: `${base}-end.png` })
    }
  })
}

test("the last content is never hidden behind the tab bar", async ({ page }) => {
  await page.goto("/today")
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const gap = await page.evaluate(() => {
    const nav = document.querySelector('nav[aria-label="Main"]')!.getBoundingClientRect()
    const content = document.querySelector("main")!.lastElementChild!.getBoundingClientRect()
    return nav.top - content.bottom
  })
  expect(gap, "space between the last content and the tab bar, px").toBeGreaterThanOrEqual(0)
})

test("Today follows the wireframe on real data: streak beside the day, XP once, next check-in below", async ({ page }) => {
  // The shared member's challenge starts today (tests/e2e/support/seed.ts); no test completes their tasks.
  await page.goto("/today")
  await expect(page.getByText("Mock data")).toHaveCount(0) // Today is real now
  const progress = page.getByRole("region", { name: "Challenge progress" })
  await expect(progress.getByText("Day 1 of 75")).toBeVisible()
  await expect(progress.getByRole("status", { name: /^0 days? streak$/ })).toBeVisible() // Trophy StreakBadge
  await expect(page.getByText(/^\d+\/\d+ XP$/)).toHaveCount(1)
  await expect(page.getByText("0/100 XP")).toBeVisible()
  await expect(page.getByText("Today: 0/8 completed")).toBeVisible()
  const card = page.getByLabel("Check-in milestones") // Trophy MilestoneCard
  await expect(card.getByRole("list", { name: "Milestones" }).getByText(/^Day \d+:/)).toHaveText(["Day 1: Baseline"])
  await expect(card.getByRole("button")).toHaveCount(0)
})

test("Today photo tasks open by keyboard and return focus on dismissal", async ({ page }, info) => {
  await page.goto("/today")
  const progress = page.getByRole("region", { name: "Challenge progress" })
  await expect(progress.getByRole("progressbar", { name: "Challenge days elapsed" })).toHaveAttribute("aria-valuetext", "Day 1 of 75")
  await expect(progress.getByRole("progressbar", { name: "Today's tasks completed" })).toHaveAttribute("aria-valuetext", "0 of 8 completed")
  const tasks = page.getByRole("region", { name: "Shared commitments" })
  await expect(tasks.getByRole("button", { name: /Photo required/ })).toHaveCount(2)
  const workout = tasks.getByRole("button", { name: /^Workout/ })
  await expect(workout).toBeInViewport({ ratio: 1 })
  await expectPhoneRules(page)
  await page.screenshot({ path: info.outputPath("today.png") })
  await workout.focus()
  await page.keyboard.press("Enter")
  const dialog = page.getByRole("dialog", { name: "Workout" })
  await expect(dialog.getByRole("button", { name: "Take photo" })).toBeFocused()
  await expect(dialog.getByRole("button", { name: "Submit photo" })).toBeDisabled()
  await expect(dialog.getByText("Your squad can see this photo.")).toBeVisible()
  await expectPhoneRules(page)
  await page.screenshot({ path: info.outputPath("choose.png") })
  await dialog.locator('input[aria-label="Choose photo"]').setInputFiles("tests/fixtures/not-an-image.jpg")
  await expect(dialog.getByText(/couldn't be read as a photo/)).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Submit photo" })).toBeDisabled()
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
  await expect(workout).toBeFocused()
})

test("the playground renders all 17 Trophy components", async ({ page }) => {
  await page.goto("/playground")
  const headings = [
    "StreakBadge", "PointsBadge", "StreakCard", "MilestoneCard", "MilestoneList", "MilestoneGrid", "MilestoneBadge",
    "MilestoneUnlocked", "LeaderboardRankings", "LeaderboardPodium", "LeaderboardCard", "PointsAwards", "PointsChart",
    "PointsBoost (playground only)", "PointsLevelsList (playground only)", "PointsLevelsTimeline (playground only)",
  ]
  for (const name of headings) await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible()
  // StreakCalendar is rendered inside each StreakCard (the 17th component).
  await expect(page.getByRole("grid", { name: /Streak calendar week view/ })).toHaveCount(2)
  await expect(page.getByRole("list", { name: "Leaderboard rankings" })).toHaveCount(2)
  await expect(page.getByRole("list", { name: "Top 3 rankings" })).toHaveCount(2)
  await expect(page.getByRole("list", { name: "Points awards history" })).toBeVisible()
  await expect(page.locator(".recharts-surface")).toBeVisible()
})

test("the unlock celebration opens, meets the phone rules and closes", async ({ page }, testInfo) => {
  await page.goto("/playground")
  await page.getByRole("button", { name: "Preview unlock celebration" }).click()
  const dialog = page.getByRole("dialog", { name: "Day 15: Habit review" })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText("Earned Dec 8, 2026")
  await expectPhoneRules(page)
  await page.screenshot({ path: `${SCREENSHOT_DIR}/milestone-unlocked-${testInfo.project.name}.png` })
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
})

test("task status words have at least 4.5:1 contrast (review T-001 R1)", async ({ page }) => {
  await page.goto("/today")
  const results = await contrastOf(page, '[data-testid="task-status"]')
  expect(results.length).toBe(8)
  expect(results.filter((r) => r.ratio < 4.5), "status labels below 4.5:1").toEqual([])
})

test("the week calendar has no dead buttons when nothing handles a click", async ({ page }) => {
  await page.goto("/playground")
  const calendar = page.getByRole("region", { name: "Today complete fixture" }).getByRole("grid")
  await expect(calendar.getByRole("gridcell")).toHaveCount(7)
  // Real <button> tags, not the button role: the cells carry role="gridcell" (review T-001 R2).
  await expect(calendar.locator("button")).toHaveCount(0)
})

test("today's completed-day and freeze icons are readable (review T-001 R2)", async ({ page }) => {
  await page.goto("/playground")
  const card = page.getByRole("region", { name: "Today complete fixture" })
  await expect(card.getByRole("gridcell", { name: /freeze used/ })).toHaveCount(1)
  const icons = await contrastOf(page, '[aria-label="Today complete fixture"] [aria-current="date"] svg')
  expect(icons.length, "today's cell shows an icon").toBe(1)
  expect(icons[0].ratio, "today icon contrast (icons need 3:1)").toBeGreaterThanOrEqual(3)
})

test("tabs navigate and mark the current page", async ({ page }) => {
  await page.goto("/today")
  await page.getByRole("link", { name: "Ranks" }).click()
  await expect(page).toHaveURL(/\/rankings$/)
  await expect(page.getByRole("link", { name: "Ranks" })).toHaveAttribute("aria-current", "page")
  await expect(page.getByRole("heading", { level: 1, name: "Ranks" })).toBeVisible() // built in M2 stage C
})

test("the theme toggle switches light and dark", async ({ page }) => {
  await page.goto("/today")
  const toggle = page.getByRole("button", { name: /Switch to light theme/ })
  await toggle.click()
  await expect(page.locator("html")).toHaveClass(/\blight\b/)
  await page.getByRole("button", { name: /Switch to dark theme/ }).click()
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)
})

test("playground action button does something real", async ({ page }) => {
  await page.goto("/playground")
  await page.getByRole("button", { name: "Show details" }).click()
  await expect(page.getByText("Details pressed (playground only).")).toBeVisible()
})

test("each XP award shows what earned it as visible text (review T-101 R1)", async ({ page }) => {
  await page.goto("/playground")
  const rows = page.getByRole("list", { name: "Points awards history" }).getByRole("listitem")
  await expect(rows).toHaveCount(3)
  for (const [i, slot] of ["Hydration", "Nutrition", "Movement"].entries()) {
    await expect(rows.nth(i).getByText(slot, { exact: true })).toBeVisible() // no tooltip needed on touch or keyboard
  }
})

test("the unlock celebration keeps keyboard focus inside and gives it back (review T-101 R3)", async ({ page }) => {
  await page.goto("/playground")
  const opener = page.getByRole("button", { name: "Preview unlock celebration" })
  await opener.focus()
  await page.keyboard.press("Enter")
  const dialog = page.getByRole("dialog", { name: "Day 15: Habit review" })
  await expect(dialog).toBeFocused()
  const focusInside = () => page.evaluate(() => !!document.querySelector('[role="dialog"]')?.contains(document.activeElement))
  for (const key of ["Tab", "Tab", "Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab"]) {
    await page.keyboard.press(key)
    expect(await focusInside(), `focus after ${key}`).toBe(true)
  }
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()
})
