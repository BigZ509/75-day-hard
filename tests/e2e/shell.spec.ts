import { expect, test, type Page } from "@playwright/test"

const ROUTES = ["/today", "/friends", "/rankings", "/journey", "/profile", "/playground"] as const
const SCREENSHOT_ROUTES = new Set<string>(ROUTES) // every route (review T-001 R3)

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
      const raw = rgba(style.color)
      const alpha = raw[3] / 255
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

for (const route of ROUTES) {
  test(`${route} fits the phone, has 44px targets and the right theme`, async ({ page }, testInfo) => {
    await page.goto(route)
    await page.waitForLoadState("networkidle")

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0)
    expect(await smallTargets(page), "controls smaller than 44x44px").toEqual([])
    expect(await textContrastFailures(page), "text below WCAG AA contrast").toEqual([])

    const scheme = testInfo.project.use.colorScheme
    await expect(page.locator("html")).toHaveClass(scheme === "dark" ? /\bdark\b/ : /\blight\b/)

    if (SCREENSHOT_ROUTES.has(route)) {
      // Real phone views (top of the screen, then scrolled to the end), not a full-page capture: a full-page
      // capture paints the fixed tab bar where the first viewport ended, which a phone never shows.
      const base = `docs/screenshots/t01/${route.slice(1)}-${testInfo.project.name}`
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

test("Today labels mock data and renders the real Trophy components", async ({ page }) => {
  await page.goto("/today")
  await expect(page.getByRole("note")).toContainText("Mock data")
  await expect(page.getByText("Day 18 of 75")).toBeVisible()
  await expect(page.getByText("35/100 XP")).toBeVisible()
  await expect(page.getByRole("status", { name: /^12 days? streak$/ })).toBeVisible() // Trophy StreakBadge
  await expect(page.getByRole("status", { name: "35 XP today" })).toBeVisible() // Trophy PointsBadge
  await expect(page.getByRole("region", { name: "Streak summary card" })).toBeVisible() // Trophy StreakCard
})

test("task status words have at least 4.5:1 contrast (review T-001 R1)", async ({ page }) => {
  await page.goto("/today")
  const results = await contrastOf(page, '[data-testid="task-status"]')
  expect(results.length).toBe(8)
  expect(results.filter((r) => r.ratio < 4.5), "status labels below 4.5:1").toEqual([])
})

test("the week calendar has no dead buttons when nothing handles a click", async ({ page }) => {
  await page.goto("/today")
  const calendar = page.getByRole("grid", { name: /Streak calendar week view/ })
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
