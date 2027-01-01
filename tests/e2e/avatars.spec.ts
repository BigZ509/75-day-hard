import { randomUUID } from "node:crypto"

import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test"
import sharp from "sharp"

import { AVATAR_CHARACTERS, AVATAR_THINGS } from "@/lib/avatars"

import { admin } from "./support/admin"
import { latestCode, requestCode, signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { screenshotPath } from "./support/screenshot-path"
import { seedReadyChallenge } from "./support/seed"

/** T-111: choosing, uploading and moderating avatars. Every image here is generated. */
test.use({ storageState: { cookies: [], origins: [] } })
const shot = (page: Page, info: TestInfo, name: string) => page.screenshot({ path: screenshotPath(`docs/screenshots/t111/${name}-${info.project.name}.png`) })

const sheet = (page: Page) => page.getByRole("dialog", { name: "Choose your avatar" })
async function openPicker(page: Page) {
  await page.getByRole("button", { name: "Change avatar" }).click()
  await expect(sheet(page)).toBeVisible()
  await settled(sheet(page))
}
/** The first picture a fresh server handles takes a while on a busy machine. */
const UPLOAD = { timeout: 20_000 }
/** The sheet slides in; measure and photograph it at rest. */
const settled = (locator: Locator) => locator.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => null))).then(() => undefined))
const imageOf = (scope: Locator) => scope.locator('[data-slot="avatar"] img').first()
const loaded = (img: Locator) => expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0)).toBe(true)

/** Left half red, right half blue: the crop's position can be read from the result. */
async function twoColors(): Promise<Buffer> {
  const right = await sharp({ create: { width: 600, height: 600, channels: 3, background: "#0000ff" } }).png().toBuffer()
  return sharp({ create: { width: 1200, height: 600, channels: 3, background: "#ff0000" } }).composite([{ input: right, left: 600, top: 0 }]).jpeg().toBuffer()
}
/** How much of the stored picture is red, from 0 to 1, along its middle row. */
async function redShare(page: Page, img: Locator): Promise<number> {
  const response = await page.request.get((await img.getAttribute("src"))!)
  expect(response.status()).toBe(200)
  const { data, info } = await sharp(await response.body()).raw().toBuffer({ resolveWithObject: true })
  expect([info.width, info.height]).toEqual([512, 512])
  let red = 0
  for (let x = 0; x < info.width; x++) if (data[(256 * info.width + x) * info.channels] > 128) red++
  return red / info.width
}
const choose = async (page: Page, file: Buffer, name = "me.jpg") => {
  const chooser = page.waitForEvent("filechooser")
  await sheet(page).getByRole("button", { name: "Upload a picture" }).click()
  await (await chooser).setFiles({ name, mimeType: "image/jpeg", buffer: file })
}

test("chooses, keeps and gives up a built-in avatar, by tap and by keyboard", async ({ page }, info) => {
  await signInThroughUi(page, testEmail("avatar"), "Ana", "/profile")
  await openPicker(page)
  const picker = sheet(page)
  for (const [group, options] of [["Characters", AVATAR_CHARACTERS], ["Things", AVATAR_THINGS]] as const) {
    const section = picker.getByRole("region", { name: group })
    await expect(section.getByRole("radio")).toHaveCount(options.length)
    for (const { name } of options) await expect(section.getByRole("radio", { name, exact: true })).toHaveCount(1)
    expect(await section.locator("label").allInnerTexts()).toEqual(options.map((o) => o.name)) // the name is written under each
  }
  await expect(picker.getByRole("region")).toHaveCount(2) // no empty squad group
  for (const img of await picker.locator("img").all()) {
    await img.scrollIntoViewIfNeeded()
    await loaded(img)
    expect(await img.getAttribute("src")).toMatch(/^\/_next\/static\/media\//)
  }
  const shapes = await picker.locator('[data-slot="avatar"]').evaluateAll((all) => all.map((el) => el.getBoundingClientRect()).filter((r) => Math.abs(r.width - r.height) > 0.5))
  expect(shapes, "every avatar is a circle").toEqual([])
  await picker.getByRole("radio", { name: "Side Eye" }).check()
  await expect(picker.getByText(/^Side Eye\. /)).toBeVisible()
  await expectPhoneRules(page)
  await shot(page, info, "picker")
  await picker.getByRole("button", { name: "Save", exact: true }).click()
  await expect(picker).toBeHidden()
  await page.reload()
  await openPicker(page)
  await expect(picker.getByRole("radio", { name: "Side Eye" })).toBeChecked()

  // Keyboard only: arrows move through the options, Enter on Save saves, Escape leaves without saving.
  await picker.getByRole("radio", { name: "Side Eye" }).focus()
  await page.keyboard.press("ArrowRight")
  await expect(picker.getByRole("radio", { name: "No Comment" })).toBeChecked()
  await picker.getByRole("button", { name: "Save", exact: true }).focus()
  await page.keyboard.press("Enter")
  await expect(picker).toBeHidden()
  await openPicker(page)
  await expect(picker.getByRole("radio", { name: "No Comment" })).toBeChecked()
  await picker.getByRole("radio", { name: "Hype" }).check()
  await page.keyboard.press("Escape")
  await expect(picker).toBeHidden()

  await openPicker(page)
  await expect(picker.getByRole("radio", { name: "No Comment" })).toBeChecked()
  await picker.getByRole("radio", { name: "Use my initial" }).check()
  await picker.getByRole("button", { name: "Save", exact: true }).click()
  await expect(picker).toBeHidden()
  await page.reload()
  await expect(page.locator('main [data-slot="avatar"]').first()).toHaveText("A")
})

test("keeps Save in view on every phone, without covering the last row, and long names inside the grid", async ({ page }) => {
  const email = testEmail("avatar-save")
  await signInThroughUi(page, email, "Ana", "/profile")
  const { groupId, userId } = await seedReadyChallenge(email)
  for (const name of ["Supercalifragilisticexpialidocious pics", "Four words that wrap over", "Ok"]) {
    const added = await admin.from("avatar_pictures").insert({ group_id: groupId, added_by: userId, name, object_path: `test/${randomUUID()}`, stored_at: new Date().toISOString() })
    if (added.error) throw added.error
  }
  const width = page.viewportSize()!.width
  for (const [w, h] of [[width, 844], [320, 568], [375, 667], [430, 932]]) {
    await page.setViewportSize({ width: w, height: h })
    await page.reload()
    await openPicker(page)
    const picker = sheet(page)
    const save = picker.getByRole("button", { name: "Save", exact: true })
    const list = picker.getByRole("radiogroup", { name: "Avatars" })
    const at = async () => (await save.boundingBox())!
    const top = await at()
    expect(top.y + top.height, `${w}x${h}`).toBeLessThanOrEqual(h)
    await expect(save).toBeInViewport({ ratio: 1 })
    await list.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    expect(await at()).toEqual(top)
    const last = (await picker.getByRole("radio", { name: "Use my initial" }).locator("..").boundingBox())!
    expect(last.y + last.height, "the last row ends above Save").toBeLessThanOrEqual(top.y)
    await picker.getByRole("radio", { name: "Use my initial" }).click({ trial: true }) // nothing lies on top of it

    // Four per row, and no name leaves its own column, squad names included.
    for (const section of await picker.getByRole("region").all()) {
      const cells = await section.locator("label").evaluateAll((labels) => labels.map((l) => ({ left: Math.round(l.getBoundingClientRect().left), width: Math.round(l.getBoundingClientRect().width), overflow: l.scrollWidth - l.clientWidth })))
      expect(new Set(cells.map((c) => c.left)).size).toBe(Math.min(4, cells.length))
      expect(new Set(cells.map((c) => c.width)).size).toBe(1)
      expect(Math.max(...cells.map((c) => c.overflow))).toBeLessThanOrEqual(0)
    }
    // Every built-in name is written out in full, also at 320px.
    for (const group of ["Characters", "Things"]) {
      const cut = await picker.getByRole("region", { name: group }).locator("label > span:last-child").evaluateAll((names) => names.filter((n) => n.scrollHeight > n.clientHeight + 1).map((n) => n.textContent))
      expect(cut, `names cut at ${w}px`).toEqual([])
    }
    // Screen readers get the whole name, also where the text is cut.
    await expect(picker.getByRole("radio", { name: "Supercalifragilisticexpialidocious pics", exact: true })).toHaveCount(1)
    await expectPhoneRules(page)
    await page.keyboard.press("Escape")
    await expect(picker).toBeHidden()
  }
})

test("fits an uploaded picture by dragging, buttons and keys, and a failure keeps the current avatar", async ({ page }, info) => {
  test.setTimeout(90_000)
  await signInThroughUi(page, testEmail("avatar-upload"), "Ana", "/profile")
  await openPicker(page)
  await choose(page, Buffer.from("this is not a picture"))
  await expect(sheet(page).getByRole("alert")).toContainText("couldn't be read as a picture")

  await choose(page, await twoColors())
  const crop = page.getByRole("dialog", { name: "Fit your picture" })
  const frame = crop.getByRole("group", { name: "Your picture in the round frame" })
  await expect(crop.getByRole("button", { name: "Use this picture" })).toBeEnabled()
  await expectPhoneRules(page)
  await shot(page, info, "crop")

  // A refused upload: the message says so, and nothing changed.
  await page.route("**/api/avatar", (route) => route.fulfill({ status: 429, json: { error: "rate_limited" } }))
  await crop.getByRole("button", { name: "Use this picture" }).click()
  await expect(crop.getByRole("alert")).toContainText("Nothing changed")
  await page.unroute("**/api/avatar")

  // The middle is half red, half blue. Dragging the picture right shows more red.
  const box = (await frame.boundingBox())!
  await page.mouse.move(box.x + 100, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x + 100 + box.width / 4, box.y + 100, { steps: 5 })
  await page.mouse.up()
  await crop.getByRole("button", { name: "Use this picture" }).click()
  await expect(crop).toBeHidden(UPLOAD)
  const mine = imageOf(page.locator("main"))
  await expect(mine).toHaveAttribute("src", /^\/api\/avatar\?id=/)
  await loaded(mine)
  expect(await redShare(page, mine)).toBeCloseTo(0.75, 1)
  const first = await mine.getAttribute("src")

  // The same with keys: 20 presses left hide all the red. Then zoom in and out again with the buttons.
  await openPicker(page)
  await expect(sheet(page).getByRole("radio", { name: "Your picture" })).toBeChecked()
  await choose(page, await twoColors())
  await expect(crop.getByRole("button", { name: "Use this picture" })).toBeEnabled()
  await frame.focus()
  for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowLeft")
  await crop.getByRole("button", { name: "Zoom in" }).click()
  await page.keyboard.press("Tab")
  await crop.getByRole("button", { name: "Move left" }).click()
  await expect(crop.getByRole("slider", { name: "Zoom" })).toHaveAttribute("aria-valuetext", "120%")
  await crop.getByRole("button", { name: "Use this picture" }).focus()
  await page.keyboard.press("Enter")
  await expect(crop).toBeHidden(UPLOAD)
  await expect(mine).not.toHaveAttribute("src", first!)
  expect(await redShare(page, mine)).toBe(0)
  expect((await page.request.get(first!)).status(), "the old picture is gone").toBe(404)

  // A picture that can't be loaded becomes the initial.
  await page.route("**/api/avatar?id=*", (route) => route.fulfill({ status: 404 }))
  await page.reload()
  await expect(page.locator('main [data-slot="avatar"]').first()).toHaveText("A")
})

test("zooms with two fingers", async ({ page }) => {
  await signInThroughUi(page, testEmail("avatar-pinch"), "Ana", "/profile")
  await openPicker(page)
  await choose(page, await twoColors())
  const crop = page.getByRole("dialog", { name: "Fit your picture" })
  await expect(crop.getByRole("button", { name: "Use this picture" })).toBeEnabled()
  const box = (await crop.getByRole("group", { name: "Your picture in the round frame" }).boundingBox())!
  const touch = await page.context().newCDPSession(page)
  const fingers = (apart: number) => [{ x: box.x + 128 - apart, y: box.y + 128, id: 1 }, { x: box.x + 128 + apart, y: box.y + 128, id: 2 }]
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(30) })
  for (const apart of [36, 42, 48, 54, 60]) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(apart) })
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
  await expect(crop.getByRole("slider", { name: "Zoom" })).toHaveAttribute("aria-valuetext", /^(19|20)\d%$/)
})

test("lets a squad admin run the squad's set and remove a member's picture; the member is told why", async ({ page, browser }, info) => {
  test.setTimeout(120_000)
  const email = testEmail("avatar-admin")
  await signInThroughUi(page, email, "Ana", "/profile")
  const { groupId } = await seedReadyChallenge(email, "Dawn Patrol")
  // Ben signs in on his own phone and joins.
  const other = await browser.newContext({ ...info.project.use, storageState: { cookies: [], origins: [] } })
  const ben = await other.newPage()
  const benEmail = testEmail("avatar-ben")
  await signInThroughUi(ben, benEmail, "Ben", "/profile")
  const { data: users } = await admin.from("profiles").select("user_id").eq("handle", "Ben").order("created_at", { ascending: false }).limit(1)
  await admin.from("group_members").insert({ group_id: groupId, user_id: users![0].user_id })

  await page.reload()
  await page.getByRole("button", { name: "Squad pictures" }).click()
  const set = page.getByRole("dialog", { name: "Squad pictures" })
  await expect(set.getByText("No pictures yet.")).toBeVisible()
  const chooser = page.waitForEvent("filechooser")
  await set.getByRole("button", { name: "Add a picture" }).click()
  await (await chooser).setFiles({ name: "x.jpg", mimeType: "image/jpeg", buffer: await twoColors() })
  const fit = page.getByRole("dialog", { name: "Fit the picture" })
  await fit.getByRole("button", { name: "Add to squad" }).click()
  await expect(fit.getByRole("alert")).toContainText("Give the picture a name")
  await fit.getByRole("textbox", { name: "Name", exact: true }).fill("Red and blue")
  await expectPhoneRules(page)
  await fit.getByRole("button", { name: "Add to squad" }).click()
  await expect(set.getByText("Red and blue")).toBeVisible(UPLOAD)
  await set.getByRole("button", { name: "Rename Red and blue" }).click()
  await set.getByRole("textbox", { name: "Name", exact: true }).fill("Half and half")
  await set.getByRole("button", { name: "Save name" }).click()
  await expect(set.getByText("Half and half")).toBeVisible()
  await settled(set)
  await expectPhoneRules(page)
  await shot(page, info, "squad-set")
  await page.keyboard.press("Escape")

  // Ben finds it first in his picker, wears it, and Ana sees it next to his name.
  await ben.reload()
  await openPicker(ben)
  await expect(sheet(ben).getByRole("region").first().getByRole("radio", { name: "Half and half" })).toHaveCount(1)
  await sheet(ben).getByRole("radio", { name: "Half and half" }).check()
  await sheet(ben).getByRole("button", { name: "Save", exact: true }).click()
  await expect(sheet(ben)).toBeHidden()
  await page.reload()
  const row = page.getByRole("listitem").filter({ hasText: "Ben" })
  await loaded(imageOf(row))
  await expect(row.getByRole("button", { name: /Remove/ })).toHaveCount(0) // not his upload

  // The admin removes it from the set: Ben is back on his initial and told why.
  await page.getByRole("button", { name: "Squad pictures" }).click()
  await set.getByRole("button", { name: "Remove Half and half" }).first().click()
  await set.getByRole("button", { name: "Remove Half and half" }).last().click()
  await expect(set.getByText("No pictures yet.")).toBeVisible()
  await page.keyboard.press("Escape")
  await ben.reload()
  await expect(ben.getByText(/The squad picture you used was removed/)).toBeVisible()
  await ben.getByRole("button", { name: "Got it" }).click()
  await expect(ben.getByText(/The squad picture you used was removed/)).toHaveCount(0)

  // The same for a picture he uploaded.
  await openPicker(ben)
  await choose(ben, await twoColors())
  await ben.getByRole("button", { name: "Use this picture" }).click()
  await expect(ben.getByRole("dialog")).toBeHidden(UPLOAD)
  await page.reload()
  await row.getByRole("button", { name: "Remove Ben's picture" }).click()
  const confirm = page.getByRole("dialog", { name: "Remove Ben's picture?" })
  await settled(confirm)
  await expectPhoneRules(page)
  await shot(page, info, "remove")
  await confirm.getByRole("button", { name: "Remove", exact: true }).click()
  await expect(confirm).toBeHidden()
  await expect(row.locator('[data-slot="avatar"]')).toHaveText("B")
  await ben.reload()
  await expect(ben.getByText(/A squad admin removed your picture/)).toBeVisible()
  await expectPhoneRules(ben)
  await shot(ben, info, "notice")
  await other.close()
})

test("offers an avatar on the first-run name screen, and lets a new member skip it", async ({ page }, info) => {
  const email = testEmail("avatar-first")
  await page.goto("/sign-in?next=%2Fprofile")
  const at = await requestCode(page, email)
  await page.getByLabel("6-digit code").fill(await latestCode(email, at))
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page).toHaveURL(/\/welcome\?/)
  await page.getByRole("button", { name: "Choose an avatar" }).click()
  await sheet(page).getByRole("radio", { name: "Open road" }).check()
  await sheet(page).getByRole("button", { name: "Save", exact: true }).click()
  await expect(sheet(page)).toBeHidden()
  await loaded(imageOf(page.locator("body")))
  await expectPhoneRules(page)
  await shot(page, info, "welcome")
  await page.getByLabel("Your name").fill("Ana")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page).toHaveURL("/profile")
  await loaded(imageOf(page.locator("main")))
  // Skipping is what every other test does: signInThroughUi continues without choosing.
})
