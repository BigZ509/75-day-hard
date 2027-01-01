import { expect, test, type Page, type TestInfo } from "@playwright/test"

import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { screenshotPath } from "./support/screenshot-path"
import { seedReadyChallenge } from "./support/seed"
import { seedStory, withoutLiveUpdates } from "./support/story"

/** T-108: the photo wall. */
test.use({ storageState: { cookies: [], origins: [] } })
const shot = (page: Page, info: TestInfo, name: string) => page.screenshot({ path: screenshotPath(`docs/screenshots/t108/${name}-${info.project.name}.png`) })

test("opens the wall, a photo with its reactions, and comes back to the same place", async ({ page }, info) => {
  test.setTimeout(120_000)
  await withoutLiveUpdates(page)
  const email = testEmail("wall")
  await signInThroughUi(page, email, "Ana", "/profile")
  await seedStory(email, { past: [8, 7, 8], today: 1 }, [
    { name: "Ben", past: [8, 8, 8], today: 2 },
    { name: "Chloe", past: [3, 0, 6] },
    { name: "Dev", past: [8, 8, 8], today: 2, shares: false },
  ])
  await page.goto("/friends")
  const views = page.getByRole("navigation", { name: "Friends views" })
  await expect(views.getByRole("link", { name: "Activity" })).toHaveAttribute("aria-current", "page")
  await views.getByRole("link", { name: "Photos" }).click()
  await expect(page).toHaveURL("/friends/photos")
  await expect(views.getByRole("link", { name: "Photos" })).toHaveAttribute("aria-current", "page")
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Friends/ })).toHaveAttribute("aria-current", "true")

  // Newest day first, three per row. Today: one of Ana's, two of Ben's, none of Dev's (kept private).
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Day 4 Today", /^Day 3/, /^Day 2/, /^Day 1/])
  const today = page.getByRole("region", { name: /^Day 4/ })
  await expect(today.getByRole("button")).toHaveCount(3)
  const tops = await today.getByRole("button").evaluateAll((tiles) => tiles.map((t) => Math.round(t.getBoundingClientRect().top)))
  expect(new Set(tops).size, "three photos share one row").toBe(1)
  await expect(page.getByRole("img", { name: /Dev/ })).toHaveCount(0)
  await expect.poll(() => today.getByRole("img").first().evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  for (const src of await page.locator("main img").evaluateAll((imgs) => imgs.map((i) => i.getAttribute("src")!))) expect(src).toMatch(/^\/api\/photo\?path=[^&]+&size=small$/)
  // Every picture says whose it is, without a tap (T-110).
  await expect(today.getByRole("button", { name: /^Your / }).getByText("You", { exact: true })).toBeVisible()
  await expect(today.getByText("Ben", { exact: true })).toHaveCount(2)
  await expectPhoneRules(page)
  await shot(page, info, "photos")

  const tile = page.getByRole("region", { name: /^Day 3/ }).getByRole("button", { name: "Ben's Workout photo, day 3" })
  await tile.scrollIntoViewIfNeeded()
  const scroll = await page.evaluate(() => window.scrollY)
  await tile.click()
  const viewer = page.getByRole("dialog", { name: "Ben's Workout" })
  await expect(viewer).toBeFocused()
  await expect(viewer.getByText(/^Day 3 · /)).toBeVisible()
  const large = viewer.getByRole("img", { name: "Ben's Workout photo" })
  await expect.poll(() => large.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await viewer.getByRole("button", { name: "React", exact: true }).click()
  await page.keyboard.press("Escape") // closes the choices, not the viewer
  await expect(viewer.getByRole("button", { name: "Fire" })).toBeHidden()
  await viewer.getByRole("button", { name: "React", exact: true }).click()
  await viewer.getByRole("button", { name: "Fire" }).click()
  await expect(viewer.getByRole("button", { name: "React. Fire 1, yours" })).toBeVisible()
  await viewer.getByRole("button", { name: "Comment" }).click()
  await viewer.getByRole("textbox").fill("Great light!")
  await viewer.getByRole("button", { name: "Post" }).click()
  await expect(viewer.getByRole("list", { name: "Comments" }).getByText("Great light!")).toBeVisible()
  await expect(viewer.getByRole("list", { name: "Comments" }).locator('[data-slot="avatar"]')).toHaveText("A") // Ana's initial
  await expectPhoneRules(page)
  await shot(page, info, "photo-open")
  await viewer.getByRole("button", { name: "Close photo" }).click()
  await expect(viewer).toBeHidden()
  await expect(tile).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll)

  // Opened again without a reload, the reaction and the comment are there (T-113, R10).
  const reopened = async () => {
    await tile.click()
    await expect(viewer.getByRole("button", { name: "React. Fire 1, yours" })).toBeVisible()
    await viewer.getByRole("button", { name: "Comments (1)" }).click()
    // Closing the photo reads the page again, and Next loads the comments only after that: up to 10 s on a busy Mac.
    await expect(viewer.getByRole("list", { name: "Comments" }).getByText("Great light!")).toBeVisible({ timeout: 20_000 })
    await viewer.getByRole("button", { name: "Close photo" }).click()
    await expect(tile).toBeFocused()
  }
  await reopened()
  // Back on Activity, which was read before the reaction, the same photo shows both; and a reload keeps them.
  await page.goBack()
  await expect(page).toHaveURL("/friends")
  await expect(views.getByRole("link", { name: "Activity" })).toHaveAttribute("aria-current", "page")
  const bensDay3 = page.getByRole("list", { name: "Squad activity" }).getByRole("listitem").filter({ has: page.getByRole("button", { name: "React. Fire 1, yours" }) }).first()
  await expect(bensDay3.getByText("Ben completed 8 tasks", { exact: true })).toBeVisible()
  const onPhoto = bensDay3.getByRole("group", { name: "Reactions: Ben's Workout" })
  await expect(onPhoto.getByRole("button", { name: "React. Fire 1, yours" })).toBeVisible()
  await expect(onPhoto.getByRole("button", { name: "Comments (1)" })).toBeVisible()
  await views.getByRole("link", { name: "Photos" }).click()
  await expect(page).toHaveURL("/friends/photos")
  await page.reload()
  await reopened()
})

test("loads older photos on request, and a photo that can't load becomes a placeholder", async ({ page }) => {
  test.setTimeout(120_000)
  await withoutLiveUpdates(page)
  const email = testEmail("wall-older")
  await signInThroughUi(page, email, "Ana", "/profile")
  await seedStory(email, { past: [8, 8, 8, 8] }, [{ name: "Ben", past: [8, 8, 8, 8] }, { name: "Chloe", past: [8, 8, 8, 8] }]) // 24 photos
  await page.route(/\/api\/photo/, (route) => route.fulfill({ status: 404 }))
  await page.goto("/friends/photos")
  await expect(page.getByRole("img", { name: /photo, day 4, not available$/ })).toHaveCount(6)
  await page.unroute(/\/api\/photo/)
  await page.reload()
  const tiles = page.locator("main section").getByRole("button")
  await expect(tiles).toHaveCount(18)
  await page.getByRole("link", { name: "Show older photos" }).click()
  await expect(tiles).toHaveCount(24)
  expect(new Set(await page.locator("main section img").evaluateAll((imgs) => imgs.map((i) => i.getAttribute("src")))).size).toBe(24)
  await expect(page.getByRole("link", { name: "Show older photos" })).toHaveCount(0)
})

test("invites the first photo without pressure", async ({ page }, info) => {
  const email = testEmail("wall-empty")
  await signInThroughUi(page, email, "Ana", "/profile")
  await seedReadyChallenge(email)
  await page.goto("/friends/photos")
  await expect(page.getByRole("heading", { name: "No photos yet" })).toBeVisible()
  await expectPhoneRules(page)
  await shot(page, info, "photos-empty")
})
