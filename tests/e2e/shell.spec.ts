import { expect, test, type Page } from "@playwright/test"

const ROUTES = ["/today", "/friends", "/rankings", "/journey", "/profile", "/playground"] as const
const SCREENSHOT_ROUTES = new Set<string>(ROUTES) // every route (review T-001 R3)
const SCREENSHOT_DIR = "docs/screenshots/t101"

/**
 * WCAG contrast between an element's text/icon color and the first opaque background behind it, measured in
 * the browser. Colors are painted on a canvas to get sRGB values, so oklch() theme tokens are handled too.
 */
async function contrastOf(page: Page, selector: string) {
  return page.evaluate((sel) => {
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!
    const rgba = (color: string) => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = "#000"
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 1, 1)
      return Array.from(ctx.getImageData(0, 0, 1, 1).data)
    }
    const luminance = ([r, g, b]: number[]) =>
      [r, g, b]
        .map((v) => v / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
    return Array.from(document.querySelectorAll(sel)).map((el) => {
      // Composite the background stack: collect layers up to the first opaque one, then blend them from the
      // bottom up (a 15%-tinted panel over a dark page is dark, not the solid tint color).
      const layers: number[][] = []
      let node: Element | null = el
      while (node) {
        const layer = rgba(getComputedStyle(node).backgroundColor)
        if (layer[3] > 0) layers.push(layer)
        if (layer[3] === 255) break
        node = node.parentElement
      }
      let bg = layers.length && layers[layers.length - 1][3] === 255 ? layers.pop()! : rgba(getComputedStyle(document.documentElement).backgroundColor)
      if (bg[3] === 0) bg = [255, 255, 255, 255]
      for (const layer of layers.reverse()) {
        const a = layer[3] / 255
        bg = [0, 1, 2].map((i) => layer[i] * a + bg[i] * (1 - a)).concat(255)
      }
      // Blend a semi-transparent color over the background, as the eye sees it (e.g. text-muted-foreground/20).
      const raw = rgba(getComputedStyle(el).color)
      const alpha = raw[3] / 255
      const fg = luminance(raw.slice(0, 3).map((c, i) => c * alpha + bg[i] * (1 - alpha)))
      const back = luminance(bg)
      return {
        text: (el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 30),
        ratio: Math.round(((Math.max(fg, back) + 0.05) / (Math.min(fg, back) + 0.05)) * 100) / 100,
      }
    })
  }, selector)
}

/**
 * Every visible text on the page below the WCAG AA minimum: 4.5:1 for normal text, 3:1 for large text
 * (at least 24px, or at least 18.66px and bold). Text inside disabled controls is exempt (WCAG 1.4.3).
 * DESIGN_SYSTEM.md: "Validate contrast in both themes; don't assume defaults pass for every text size."
 */
async function textContrastFailures(page: Page) {
  return page.evaluate(() => {
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!
    const rgba = (color: string) => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = "#000"
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 1, 1)
      return Array.from(ctx.getImageData(0, 0, 1, 1).data)
    }
    const luminance = ([r, g, b]: number[]) =>
      [r, g, b]
        .map((v) => v / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
    const failures: { text: string; ratio: number; required: number }[] = []
    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      const ownText = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? "")
        .join("")
        .trim()
      if (!ownText) continue
      const rect = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      if (rect.width === 0 || rect.height === 0 || style.visibility === "hidden") continue
      if (el.closest("[disabled]")) continue
      // Composite the background stack: collect layers up to the first opaque one, then blend them from the
      // bottom up (a 15%-tinted panel over a dark page is dark, not the solid tint color).
      const layers: number[][] = []
      let node: Element | null = el
      while (node) {
        const layer = rgba(getComputedStyle(node).backgroundColor)
        if (layer[3] > 0) layers.push(layer)
        if (layer[3] === 255) break
        node = node.parentElement
      }
      let bg = layers.length && layers[layers.length - 1][3] === 255 ? layers.pop()! : rgba(getComputedStyle(document.documentElement).backgroundColor)
      if (bg[3] === 0) bg = [255, 255, 255, 255]
      for (const layer of layers.reverse()) {
        const a = layer[3] / 255
        bg = [0, 1, 2].map((i) => layer[i] * a + bg[i] * (1 - a)).concat(255)
      }
      // CSS opacity on the element or any ancestor fades the text too (e.g. a locked badge at opacity-50, T01b).
      let opacity = 1
      for (let n: Element | null = el; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity)
      const raw = rgba(style.color)
      const alpha = (raw[3] / 255) * opacity
      const fg = luminance(raw.slice(0, 3).map((c, i) => c * alpha + bg[i] * (1 - alpha)))
      const back = luminance(bg)
      const ratio = Math.round(((Math.max(fg, back) + 0.05) / (Math.min(fg, back) + 0.05)) * 100) / 100
      const size = parseFloat(style.fontSize)
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700)
      const required = large ? 3 : 4.5
      if (ratio < required) failures.push({ text: ownText.slice(0, 40), ratio, required })
    }
    return failures
  })
}

/** Every visible interactive element smaller than 44x44px (DESIGN_SYSTEM.md minimum target). */
async function smallTargets(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('a[href], button, input, select, textarea, summary, [role="button"]'))
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"
      })
      .map((el) => {
        const r = el.getBoundingClientRect()
        const name = (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 40)
        return { name, width: Math.round(r.width), height: Math.round(r.height) }
      })
      .filter((t) => t.width < 44 || t.height < 44)
  )
}

/** The phone rules every screen must meet: no sideways scroll, 44px targets, WCAG AA text contrast. */
async function expectPhoneRules(page: Page) {
  // Compare with the phone's real width, not window.innerWidth: mobile Chrome widens the layout viewport to fit
  // content that is too wide, so innerWidth grows with the overflow and the difference stays 0 (found in T01b).
  const phoneWidth = page.viewportSize()!.width
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth)
  // Soft checks: one run reports every broken rule, not just the first.
  expect.soft(pageWidth - phoneWidth, "horizontal overflow in px").toBeLessThanOrEqual(0)
  expect.soft(await smallTargets(page), "controls smaller than 44x44px").toEqual([])
  expect.soft(await textContrastFailures(page), "text below WCAG AA contrast").toEqual([])
}

for (const route of ROUTES) {
  test(`${route} fits the phone, has 44px targets and the right theme`, async ({ page }, testInfo) => {
    // Every request must stay on our own server: no third-party avatars, fonts or trackers (privacy).
    const outside: string[] = []
    page.on("request", (request) => {
      if (!request.url().startsWith("http://127.0.0.1:3100/") && !request.url().startsWith("data:")) outside.push(request.url())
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

test("Today follows the wireframe: streak beside the day, XP once, next check-in below", async ({ page }) => {
  await page.goto("/today")
  await expect(page.getByRole("note")).toContainText("Mock data")
  const progress = page.getByRole("region", { name: "Challenge progress" })
  await expect(progress.getByText("Day 18 of 75")).toBeVisible()
  await expect(progress.getByRole("status", { name: /^12 days? streak$/ })).toBeVisible() // Trophy StreakBadge
  // T01 also showed today's XP in a Trophy PointsBadge ("35 XP today"); the total now appears only once.
  await expect(page.getByRole("status", { name: /XP today/ })).toHaveCount(0)
  await expect(page.getByText(/^\d+\/\d+ XP$/)).toHaveCount(1)
  await expect(page.getByText("35/100 XP")).toBeVisible()
  const card = page.getByLabel("Check-in milestones") // Trophy MilestoneCard
  await expect(card.getByText("Badges Unlocked")).toBeVisible()
  await expect(card.getByRole("list", { name: "Milestones" }).getByText(/^Day \d+:/)).toHaveText([
    "Day 1: Baseline", "Day 7: First week", "Day 15: Habit review", "Day 25: One-third",
  ])
  await expect(card.getByRole("button")).toHaveCount(0) // no dead "See all" button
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
  await expect(page.getByText("Not built yet: arrives in T08")).toBeVisible()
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
