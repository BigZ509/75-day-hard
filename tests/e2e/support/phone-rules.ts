import { expect, type Page } from "@playwright/test"

/** The phone rules every screen must meet, shared by all browser specs (moved from shell.spec.ts unchanged, M1). */

/**
 * WCAG contrast between an element's text/icon color and the first opaque background behind it, measured in
 * the browser. Colors are painted on a canvas to get sRGB values, so oklch() theme tokens are handled too.
 */
export async function contrastOf(page: Page, selector: string) {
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
export async function textContrastFailures(page: Page) {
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
export async function smallTargets(page: Page) {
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
export async function expectPhoneRules(page: Page) {
  // Measure a settled page. Buttons fade back from their disabled 50% opacity after a form submit (transition-all),
  // and a check taken mid-fade read 4.18:1 and 3.38:1 on "Sign in". Wait for the network and for running CSS
  // transitions/animations to finish (endless ones are skipped; 2 s cap). The rules themselves are unchanged.
  await page.waitForLoadState("networkidle")
  await page.evaluate(async () => {
    const finite = document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity)
    await Promise.race([Promise.all(finite.map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 2000))])
  })
  // Compare with the phone's real width, not window.innerWidth: mobile Chrome widens the layout viewport to fit
  // content that is too wide, so innerWidth grows with the overflow and the difference stays 0 (found in T01b).
  const phoneWidth = page.viewportSize()!.width
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth)
  // Soft checks: one run reports every broken rule, not just the first.
  expect.soft(pageWidth - phoneWidth, "horizontal overflow in px").toBeLessThanOrEqual(0)
  expect.soft(await smallTargets(page), "controls smaller than 44x44px").toEqual([])
  expect.soft(await textContrastFailures(page), "text below WCAG AA contrast").toEqual([])
}
