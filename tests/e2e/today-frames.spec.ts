import { expect, test, type Page } from "@playwright/test"

import { admin } from "./support/admin"
import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { seedReadyChallenge } from "./support/seed"
import { seedStory } from "./support/story"

/** T-110: Today as a page of eight frames, with the phone's camera one tap away. */
test.use({ storageState: { cookies: [], origins: [] } })

const PHOTO = "tests/fixtures/workout-with-exif.jpg"
const frames = (page: Page) => page.getByRole("list", { name: "Today's tasks" })

/** How many frames are completely visible above the tab bar, without scrolling. */
const visibleFrames = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector('nav[aria-label="Main"]')!.getBoundingClientRect().top
    return [...document.querySelectorAll("[data-task]")].filter((li) => li.getBoundingClientRect().bottom <= bar + 1).length
  })

async function member(page: Page, name: string, squad: string) {
  const email = testEmail(name)
  await signInThroughUi(page, email, "Sam", "/profile")
  return { email, ...(await seedReadyChallenge(email, squad)) }
}

test("camera and library open with one tap, cancelling changes nothing, and the photo lands in its frame", async ({ page }, info) => {
  test.setTimeout(120_000)
  const { userId } = await member(page, "frames", "Night Shift")
  await page.goto("/today")
  await expect(frames(page).getByRole("listitem")).toHaveCount(8)
  await expectPhoneRules(page)

  // One tap each. A chooser that is dismissed leaves Today as it was.
  const camera = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Take Workout photo" }).click()
  expect(await (await camera).element().getAttribute("capture")).toBe("environment")
  await expect(page.getByRole("dialog")).toHaveCount(0)

  const library = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Choose Movement photo" }).click()
  const chooser = await library
  expect(await chooser.element().getAttribute("capture")).toBeNull()
  await chooser.setFiles(PHOTO)

  const sheet = page.getByRole("dialog", { name: "Movement" })
  await expect(sheet.getByRole("img", { name: "Your photo, ready to send" })).toBeVisible()
  await expect(sheet.getByRole("radio", { name: "Night Shift" })).toBeChecked()
  await sheet.getByRole("radio", { name: "Only you" }).check()
  await expectPhoneRules(page)

  // A failed upload says so where it can be seen, and keeps the photo and the choice.
  await page.route("**/api/proof", (route) => route.abort("failed"), { times: 1 })
  await sheet.getByRole("button", { name: "Submit for 15 XP" }).click()
  await expect(sheet.getByRole("alert")).toBeInViewport({ ratio: 1 })
  await expect(sheet.getByRole("alert")).toContainText("Couldn't send the photo")
  await expect(sheet.getByRole("radio", { name: "Only you" })).toBeChecked()
  await sheet.getByRole("button", { name: "Retry upload" }).click()

  await expect(sheet).toBeHidden()
  await expect(page.getByRole("status").filter({ hasText: "Movement proof accepted, +15 XP" })).toBeVisible()
  const done = frames(page).getByRole("listitem").filter({ hasText: "Movement" })
  await expect(done).toBeFocused()
  await expect(done.getByText("Only you")).toBeVisible()
  const photo = done.getByRole("img", { name: "Your Movement photo" })
  await expect.poll(() => photo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect(page.getByText("15/100 XP")).toBeVisible()
  // Looking at another task and closing it goes back to that task, not to the one finished before.
  const reading = frames(page).getByRole("button", { name: /^Reading/ })
  await reading.click()
  await expect(page.getByRole("dialog", { name: "Reading" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(reading).toBeFocused()
  const { data } = await admin.from("proof_photos").select("shared, kind").eq("user_id", userId)
  expect(data).toEqual([{ shared: false, kind: "task" }])
  await page.screenshot({ path: info.outputPath("photo-on-today.png") })
})

test("a draft comes before a new photo, and Nutrition offers its camera and a note", async ({ page }) => {
  test.setTimeout(120_000)
  await member(page, "frames-draft", "Draft Squad")
  await page.goto("/today")
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Take Nutrition photo" }).click()
  await (await chooser).setFiles(PHOTO)
  const sheet = page.getByRole("dialog", { name: "Nutrition" })
  await expect(sheet.getByRole("button", { name: "Use a photo" })).toHaveAttribute("aria-pressed", "true")
  await expect(sheet.getByRole("img", { name: "Your photo, ready to send" })).toBeVisible()
  await sheet.getByRole("checkbox", { name: "Keep photo on this device for offline retry" }).check()
  await expect(sheet.getByText("Saved on this device")).toBeVisible()
  await page.keyboard.press("Escape")

  // Saved: the camera buttons step aside, so nothing replaces the draft by accident.
  await expect(page.getByRole("button", { name: /^Nutrition\. Photo or note, 15 XP\. Saved on this device$/ })).toBeVisible()
  await expect(page.getByRole("button", { name: "Take Nutrition photo" })).toHaveCount(0)
  await expect(page.getByText("0/100 XP")).toBeVisible()
  await page.getByRole("button", { name: /^Nutrition/ }).click()
  await expect(sheet.getByRole("img", { name: "Your photo, ready to send" })).toBeVisible()
  await sheet.getByRole("button", { name: "Discard saved draft" }).click()
  await page.getByRole("button", { name: "Write a Nutrition note" }).click()
  await expect(sheet.getByLabel("What you ate")).toBeVisible()
})

test("a queued photo says it waits, shows as pending, and never as done", async ({ page }) => {
  test.setTimeout(120_000)
  await member(page, "frames-offline", "Offline Squad")
  await page.goto("/today")
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Take Workout photo" }).click()
  await (await chooser).setFiles(PHOTO)
  const sheet = page.getByRole("dialog", { name: "Workout" })
  await sheet.getByRole("checkbox", { name: "Keep photo on this device for offline retry" }).check()
  await page.context().setOffline(true)
  await sheet.getByRole("button", { name: "Submit for 20 XP" }).click()
  await expect(sheet.getByText("Pending · no XP until it syncs")).toBeInViewport({ ratio: 1 })
  await expect(sheet.getByRole("button", { name: "Waiting for a connection" })).toBeDisabled()
  await expect(sheet.getByRole("radio", { name: "Only you" })).toBeDisabled()
  await expect(sheet.getByRole("button", { name: "Retake" })).toBeDisabled()
  await expect(sheet.getByRole("button", { name: "Discard saved draft" })).toBeEnabled()
  await page.keyboard.press("Escape")
  const tile = page.getByRole("button", { name: /^Workout\..*Pending, not sent yet$/ })
  // The photo is safe on this phone and says so, but nothing about it looks earned: no time, no XP.
  await expect(tile).toHaveText(/^Pending\s*Workout\s*Not sent yet$/)
  await expect.poll(() => tile.locator("img").evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect(page.getByText("0/100 XP")).toBeVisible()
  await page.context().setOffline(false)
  await expect(page.getByRole("status").filter({ hasText: "Workout done, +20 XP" })).toBeVisible({ timeout: 20_000 })
  await expect(frames(page).getByRole("img", { name: "Your Workout photo" })).toBeVisible()
})

test("every frame fits a phone, a finished day is marked, and the roll counts the squad without names", async ({ page }) => {
  test.setTimeout(120_000)
  const email = testEmail("frames-full")
  await signInThroughUi(page, email, "Sam", "/profile")
  await seedStory(email, { past: [8, 8, 8], today: 8, shares: false }, [{ name: "Bartholomew-Alexander Montgomery", past: [8, 8, 8], today: 3 }], "Night Shift")
  await page.goto("/today")
  await expect(page.getByRole("heading", { level: 1, name: "Day 4 of 75" })).toBeVisible()
  await expect(page.getByText("All 8 done today")).toHaveCount(1) // the pencil loop's words
  await expect(frames(page).getByText("Only you")).toHaveCount(2)
  // Nothing left to finish: the only buttons open the two photos.
  await expect(frames(page).getByRole("button")).toHaveCount(2)
  for (const slot of ["Workout", "Movement"]) await expect(frames(page).getByRole("button", { name: new RegExp(`^Your ${slot} photo, .*, Only you$`) })).toBeVisible()
  const roll = page.getByRole("link", { name: /^11 of 16 on today's roll\s*Past halfway\. 5 to go for a full roll\.$/ })
  await expect(roll).toBeVisible()
  await expect(roll).not.toContainText("Bartholomew")
  // While a streak runs, the count shares a line with today's numbers instead of pushing the frames down.
  const [numbers, count] = await Promise.all([page.getByText("100/100 XP").boundingBox(), page.getByText("3 of 3 perfect days").boundingBox()])
  expect(Math.abs(numbers!.y + numbers!.height - count!.y - count!.height), "same line").toBeLessThan(6)
  if (page.viewportSize()!.width === 390) expect(await visibleFrames(page), "frames visible at 390x844").toBe(8)
  // The reminder about notifications appears after a check on the device, so it stays below the frames and moves none.
  const reminder = page.getByRole("complementary", { name: "Notification reminder" })
  await expect(reminder).toBeVisible()
  const lastFrame = (await frames(page).getByRole("listitem").last().boundingBox())!
  expect((await reminder.boundingBox())!.y).toBeGreaterThanOrEqual(lastFrame.y + lastFrame.height)
  await reminder.getByRole("button", { name: "Dismiss notification reminder" }).click()
  await expect(reminder).toHaveCount(0)
  await expectPhoneRules(page)
  await page.setViewportSize({ width: 375, height: 667 })
  expect(await visibleFrames(page), "frames visible at 375x667").toBeGreaterThanOrEqual(5)
})

test("your own photo opens from its frame, private too, and you can change who sees it there", async ({ page }) => {
  test.setTimeout(120_000)
  const email = testEmail("frames-viewer")
  await signInThroughUi(page, email, "Sam", "/profile")
  const { userId } = await seedStory(email, { past: [8], today: 3, shares: false }, [{ name: "Ben", past: [8], today: 2 }], "Night Shift")
  await page.goto("/today")
  // Two done with a photo; Nutrition has none, so its frame doesn't open.
  const workout = frames(page).getByRole("button", { name: /^Your Workout photo/ })
  await expect(workout).toHaveAccessibleName(/, Only you$/)
  await expect(frames(page).getByRole("button", { name: /Nutrition/ })).toHaveCount(0)
  await workout.focus()
  await page.keyboard.press("Enter")
  const viewer = page.getByRole("dialog", { name: "Your Workout" })
  await expect(viewer.getByRole("radio", { name: "Only you" })).toBeChecked()
  const large = viewer.getByRole("img", { name: "Your Workout photo" })
  await expect.poll(() => large.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect(viewer.getByRole("group", { name: "Reactions: Your Workout" })).toBeVisible()
  await expectPhoneRules(page)

  await viewer.getByRole("radio", { name: "Night Shift" }).click() // it moves only once the server has saved it
  await expect(viewer.getByRole("radio", { name: "Night Shift" })).toBeChecked()
  await expect(viewer.getByText("Saved. Your squad can see this photo now.")).toBeVisible()
  const { data } = await admin.from("proof_photos").select("shared, daily_tasks!inner(slot_id, day_index)").eq("user_id", userId).eq("daily_tasks.day_index", 2).order("shared")
  expect(data!.map((row) => row.shared)).toEqual([false, true]) // this one only
  await page.keyboard.press("Escape")
  await expect(viewer).toBeHidden()
  await expect(workout).toBeFocused()
  await expect(workout).not.toHaveAccessibleName(/Only you/)
  await expect(frames(page).getByText("Only you")).toHaveCount(1) // Movement stays private
})

test("with reduced motion nothing on Today moves", async ({ page }) => {
  test.setTimeout(120_000)
  await page.emulateMedia({ reducedMotion: "reduce" })
  await member(page, "frames-still", "Still Squad")
  await page.goto("/today")
  await page.getByRole("button", { name: /^Hydration/ }).click()
  const sheet = page.getByRole("dialog", { name: "Hydration" })
  await sheet.getByRole("button", { name: "I hit my target (no count)" }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText("5/100 XP")).toBeVisible()
  const moving = await page.evaluate(() => document.getAnimations().filter((a) => Number(a.effect?.getComputedTiming().duration) > 1).map((a) => (a as CSSAnimation).animationName ?? "transition"))
  expect(moving).toEqual([])
})
