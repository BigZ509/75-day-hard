import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test"
import sharp from "sharp"

import { closeDaysFor, finishChallengeFor } from "./support/admin"
import { signInThroughUi, testEmail } from "./support/auth"
import { seedReadyChallenge } from "./support/seed"
import { expectPhoneRules } from "./support/phone-rules"
import { screenshotPath } from "./support/screenshot-path"

/**
 * The milestone's user journey with two real accounts (plan criterion 1), grown stage by stage:
 * C: squad, challenge setup, rules, goals, approvals. D: daily tasks and progress. E: the feed, and an outsider.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const SHOTS = screenshotPath("docs/screenshots/m1")
// These server actions cross Supabase and revalidate the route; the full viewport matrix can take longer than the
// default 5s assertion timeout under load even when the action succeeds.
const SERVER_ACTION_TIMEOUT = 15_000
/** Screens new in Milestone 2 go to their own folder (plan stage F). */
const M2_SCREENS = new Set(["photo-proof-drawer", "friends-day-closed", "rankings-week", "rankings-final", "journey-checkin", "journey-checkin-unlocked", "journey", "journey-perfect-day", "friends-live", "journey-recap"])

async function personPage(browser: Browser, info: TestInfo) {
  const context = await browser.newContext({ ...info.project.use, storageState: { cookies: [], origins: [] } })
  return context.newPage()
}

async function check(page: Page, info: TestInfo, name: string) {
  await expectPhoneRules(page)
  await page.screenshot({ path: `${M2_SCREENS.has(name) ? screenshotPath("docs/screenshots/m2") : SHOTS}/${name}-${info.project.name}.png` })
}

test("Alice and Bob set up a challenge together, then Bob completes tasks and both see the progress", async ({ page: alice, browser }, info) => {
  test.setTimeout(180_000)

  // Alice starts a squad; Today shows her the setup steps.
  await signInThroughUi(alice, testEmail("alice"), "Alice", "/profile")
  await alice.getByLabel("Squad name").fill("Night Shift")
  await alice.getByRole("button", { name: "Create squad" }).click()
  await alice.getByRole("button", { name: "Create invite link" }).click()
  const invite = new URL(await alice.getByLabel("Invite link").inputValue()).pathname

  // Bob joins before the challenge exists: he waits for Alice.
  const bob = await personPage(browser, info)
  const bobEmail = testEmail("bob")
  await signInThroughUi(bob, bobEmail, "Bob", invite)
  await bob.getByRole("button", { name: "Join squad" }).click()
  await expect(bob).toHaveURL(/\/welcome\?setup=1&from=invite&step=avatar$/) // the join has finished; the rest is in onboarding.spec.ts
  await bob.goto("/today")
  await expect(bob.getByRole("heading", { name: "Waiting for Alice" })).toBeVisible()
  await expect(bob.getByText("Alice will pick day 1 and your squad's time zone.")).toBeVisible()
  await check(bob, info, "today-setup-waiting")

  // Alice sets up the challenge (day 1 = today, New York) and accepts the rules.
  await alice.goto("/today")
  await expect(alice.getByRole("heading", { name: "Set up the challenge" })).toBeVisible()
  await alice.getByRole("link", { name: "Set day 1" }).click()
  await expect(alice.getByLabel("Day 1")).toBeVisible()
  await check(alice, info, "challenge-setup")
  await alice.getByRole("button", { name: "Save challenge" }).click()
  await expect(alice).toHaveURL("/challenge/rules")
  await expect(alice.getByText("Up to 100 XP a day: 70 shared and 30 personal.")).toBeVisible()
  await check(alice, info, "challenge-rules")
  await alice.getByRole("button", { name: "Accept rules" }).click()

  // Alice picks the trucker preset, edits one goal and sends them; as admin she approves her own.
  await expect(alice).toHaveURL("/challenge/goals")
  await alice.getByRole("radio", { name: /Trucker/ }).check()
  await expect(alice.getByLabel(/^Reading/)).toHaveValue(/audiobook/i)
  await alice.getByLabel(/^Reading/).fill("20 pages or 30 audiobook minutes")
  await check(alice, info, "challenge-goals")
  await alice.getByRole("button", { name: "Send for approval" }).click()
  await expect(alice).toHaveURL("/today")
  await alice.getByRole("link", { name: /goals need your approval/ }).click()
  // Wait for the approvals screen itself before measuring and capturing it (station review 11, R1).
  await expect(alice).toHaveURL("/challenge/approvals")
  await expect(alice.getByRole("heading", { name: "Approve goals", level: 1 })).toBeVisible()
  await check(alice, info, "challenge-approvals")
  await alice.getByRole("button", { name: "Approve Alice's goals" }).click()
  await expect(alice.getByText("No goals are waiting for approval.")).toBeVisible()

  // Bob accepts the rules, sends student goals; Alice approves them; both are ready.
  await bob.goto("/today")
  await expect(bob.getByRole("heading", { name: "Accept the rules" })).toBeVisible()
  await bob.getByRole("link", { name: "Review rules" }).click()
  await bob.getByRole("button", { name: "Accept rules" }).click()
  await bob.getByRole("button", { name: "Send for approval" }).click()
  await expect(bob.getByRole("heading", { name: "Waiting for Alice" })).toBeVisible()
  await expect(bob.getByText("Alice needs to approve your goals before day 1.")).toBeVisible()
  await alice.goto("/challenge/approvals")
  await alice.getByRole("button", { name: "Approve Bob's goals" }).click()
  await expect(alice.getByText("No goals are waiting for approval.")).toBeVisible()

  await bob.goto("/challenge/goals")
  await expect(bob.getByRole("status").filter({ hasText: "Approved, in effect from week 1." })).toBeVisible()
  await alice.goto("/challenge/goals")
  await expect(alice.getByRole("status").filter({ hasText: "self-approved as admin" })).toBeVisible()
  await bob.goto("/today")
  await expect(bob.getByRole("region", { name: "Waiting for Alice" })).toHaveCount(0) // setup done

  // D: Bob's day 1. Eight tasks.
  await expect(bob.getByText("Day 1 of 75")).toBeVisible()
  await expect(bob.getByTestId("task-status")).toHaveCount(8)
  // M2: workout and movement are unlocked (photo proof, D-028), so they're tappable like the others.
  await expect(bob.getByRole("button", { name: /^Workout/ })).toBeVisible()
  await expect(bob.getByRole("button", { name: /^Workout.*Photo required.*20 XP/ })).toBeVisible()
  await check(bob, info, "today-active")

  // Reading: book, amount, one takeaway.
  await bob.getByRole("button", { name: /^Reading/ }).click()
  const drawer = bob.getByRole("dialog", { name: "Reading" })
  await expect(drawer.getByText(/Your goal:/)).toBeVisible()
  await drawer.getByLabel("Book").fill("Atomic Habits")
  await drawer.getByLabel("How much").fill("12 pages")
  await drawer.getByLabel("One takeaway").fill("Small habits compound.")
  await check(bob, info, "task-drawer")
  await drawer.getByRole("button", { name: "Mark done" }).click()
  await expect(drawer).toBeHidden()
  await expect(bob.getByText("10/100 XP")).toBeVisible()
  await expect(bob.getByRole("status").filter({ hasText: "Reading done" })).toHaveText("Reading done, +10 XP")

  // M2 stage E: Alice watches Friends while Bob completes Hydration. She gets a live message and the new line within
  // 5 seconds, with no reload, and her unread count goes up.
  await alice.goto("/friends")
  await expect(alice.locator('[data-live="ready"]')).toHaveCount(1, { timeout: 15_000 })
  const aliceUrlBefore = alice.url()
  // Hydration: a count.
  await bob.getByRole("button", { name: /^Hydration/ }).click()
  await bob.getByRole("dialog", { name: "Hydration" }).getByLabel("Glasses or bottles").fill("8")
  await bob.getByRole("dialog", { name: "Hydration" }).getByRole("button", { name: "Mark done" }).click()
  await expect(alice.getByRole("status").filter({ hasText: "Bob completed Hydration" })).toBeVisible({ timeout: 5000 })
  await expect(alice.getByRole("list", { name: "Squad activity" }).getByText("Bob completed 2 tasks", { exact: true })).toBeVisible({ timeout: 5000 }) // Reading and Hydration, one card (T-107)
  expect(alice.url()).toBe(aliceUrlBefore)
  await expect(alice.getByRole("link", { name: /^Friends, \d+ unread$/ })).toBeVisible()
  await expect(alice.getByRole("list", { name: "Squad activity" }).getByRole("heading", { name: "New" })).toBeVisible() // one divider (T-105, D3)
  await check(alice, info, "friends-live")
  await alice.getByRole("button", { name: /^Mark \d+ read$/ }).click()
  await expect(alice.getByRole("link", { name: "Friends", exact: true })).toBeVisible({ timeout: SERVER_ACTION_TIMEOUT }) // no unread count any more
  await expect(alice.getByText("New", { exact: true })).toHaveCount(0)
  await expect(bob.getByText("15/100 XP")).toBeVisible()
  await expect(bob.getByText("2 of 8 done", { exact: true })).toBeVisible()

  // Progress is stored on the server: it survives a reload, and the done rows can't be tapped again.
  await bob.reload()
  await expect(bob.getByText("15/100 XP")).toBeVisible()
  await expect(bob.getByText("2 of 8 done", { exact: true })).toBeVisible()
  await expect(bob.getByRole("button", { name: /^Reading/ })).toHaveCount(0)
  await check(bob, info, "today-after-completion")

  // Alice sees what the squad did together today: Bob's two of their sixteen tasks (T-110).
  await alice.goto("/today")
  await alice.getByRole("link", { name: /^2 of 16 on today's roll/ }).click()
  await expect(alice).toHaveURL("/friends")
  await expect(alice.getByText("2 of 16 today", { exact: true })).toBeVisible() // the same count on both screens

  // A long, multi-line entry still leaves "Mark done" reachable inside the drawer (review R3).
  await bob.goto("/today")
  await bob.getByRole("button", { name: /^Reflection/ }).click()
  const reflection = bob.getByRole("dialog", { name: "Reflection" })
  await reflection.getByLabel("Your reflection").fill(Array.from({ length: 10 }, (_, i) => `Line ${i + 1}: ${"x".repeat(38)}`).join("\n"))
  await reflection.getByRole("button", { name: "Mark done" }).click()
  await expect(reflection).toBeHidden()
  await expect(bob.getByText("20/100 XP")).toBeVisible()

  // M2 stage A: photo proof through the real upload route (checked and stripped on the server, D-028).
  await bob.getByRole("button", { name: /^Workout/ }).click()
  const workout = bob.getByRole("dialog", { name: "Workout" })
  await workout.locator('input[aria-label="Choose photo"]').setInputFiles("tests/fixtures/workout-with-exif.jpg")
  await expect(workout.getByRole("img", { name: "Your photo, ready to send" })).toBeVisible()
  await expect(workout.getByRole("group", { name: "Who sees this photo?" }).getByRole("radio").first()).toBeChecked() // shared by default (D-026)
  await expect(workout.getByRole("button", { name: "Submit for 20 XP" })).toBeEnabled()
  await check(bob, info, "photo-proof-drawer")
  await bob.route("**/api/proof", (route) => route.abort("failed"), { times: 1 })
  await workout.getByRole("button", { name: "Submit for 20 XP" }).click()
  await expect(workout.getByRole("alert")).toContainText("Couldn't send the photo")
  await expect(workout.getByRole("img", { name: "Your photo, ready to send" })).toBeVisible()
  await expect(bob.getByText("20/100 XP")).toBeVisible()
  await expect(bob.getByText(/proof accepted/)).toHaveCount(0)
  await expectPhoneRules(bob)
  await bob.screenshot({ path: info.outputPath("retry.png") })
  // Hold the upload so we can see the form while it's sending: the sharing choice and the photo are locked, so what
  // goes out is what's on screen (review 03 R1).
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  await bob.route("**/api/proof", async (route) => {
    await held
    await route.continue()
  })
  await workout.getByRole("button", { name: "Retry upload" }).click()
  await expect(workout.getByRole("button", { name: "Sending photo…" })).toBeDisabled()
  await expect(workout.getByRole("radio", { name: "Only you" })).toBeDisabled()
  await expect(workout.getByRole("button", { name: "Choose photo" })).toBeDisabled()
  await expect(workout.getByRole("button", { name: "Retake" })).toBeDisabled()
  await expect(workout.getByRole("button", { name: "Close Workout" })).toBeDisabled()
  await bob.keyboard.press("Escape")
  await expect(workout).toHaveAttribute("data-state", "open")
  await expect(workout.getByRole("group", { name: "Who sees this photo?" }).getByRole("radio").first()).toBeChecked()
  await expect(bob.getByText("20/100 XP")).toBeVisible()
  release()
  await expect(workout).toBeHidden()
  await bob.unroute("**/api/proof")
  await expect(bob.getByText("40/100 XP")).toBeVisible()
  await expect(bob.getByRole("status").filter({ hasText: "Workout proof accepted" })).toContainText("+20 XP")
  await expect(bob.getByRole("button", { name: /^Workout/ })).toHaveCount(0)
  await bob.screenshot({ path: info.outputPath("accepted.png") })

  await bob.getByRole("button", { name: /^Movement/ }).click()
  const movement = bob.getByRole("dialog", { name: "Movement" })
  // After the upload, the completion itself shows "Saving…" with everything still locked (review 07 R1). The server
  // action is a POST to this page; hold it, and make sure React never warns about an action outside a transition.
  const actionWarnings: string[] = []
  bob.on("console", (m) => m.text().includes("outside of a transition") && actionWarnings.push(m.text()))
  let releaseSave!: () => void
  const saveHeld = new Promise<void>((resolve) => (releaseSave = resolve))
  await bob.route("**/today", async (route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) await saveHeld
    await route.fallback()
  })
  // The upload route: a non-image on Bob's own open task is refused after decoding; a task that isn't his is refused
  // before any image work (review R5).
  const movementId = (await movement.locator('input[name="taskId"]').getAttribute("value"))!
  const notImage = { name: "fake.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image") }
  const fake = await bob.request.post("/api/proof", { multipart: { taskId: movementId, file: notImage } })
  expect([fake.status(), (await fake.json()).error]).toEqual([400, "not_an_image"])
  const notHis = await bob.request.post("/api/proof", { multipart: { taskId: "00000000-0000-0000-0000-000000000000", file: notImage } })
  expect([notHis.status(), (await notHis.json()).error]).toEqual([403, "forbidden"])
  await movement.locator('input[aria-label="Choose photo"]').setInputFiles("tests/fixtures/workout-with-exif.jpg")
  await movement.getByRole("radio", { name: "Only you" }).check() // this one stays private
  await expect(movement.getByRole("radio", { name: "Only you" })).toBeChecked()
  await movement.getByRole("button", { name: "Submit for 15 XP" }).click()
  await expect(movement.getByRole("button", { name: "Saving…" })).toBeDisabled()
  await expect(movement.getByRole("radio", { name: "Only you" })).toBeDisabled()
  await expect(movement.getByRole("button", { name: "Close Movement" })).toBeDisabled()
  await bob.keyboard.press("Escape")
  await expect(movement).toHaveAttribute("data-state", "open")
  await expect(movement.getByRole("radio", { name: "Only you" })).toBeChecked()
  await expect(bob.getByText("40/100 XP")).toBeVisible()
  await expect(bob.getByText(/Movement proof accepted/)).toHaveCount(0)
  releaseSave()
  await expect(movement).toBeHidden()
  await bob.unroute("**/today")
  expect(actionWarnings).toEqual([])
  await expect(bob.getByText("55/100 XP")).toBeVisible()

  // M2 stage F: Bob finishes the last three, so day 1 is a perfect day (criterion 4).
  for (const [slot, fill] of [
    ["Nutrition", async (d: ReturnType<Page["getByRole"]>) => d.getByLabel("What you ate").fill("Oats, chicken, rice")],
    ["Career / skill", async (d: ReturnType<Page["getByRole"]>) => { await d.getByLabel("Minutes").fill("120"); await d.getByLabel("What you worked on").fill("Algorithms") }],
    ["Personal growth", async (d: ReturnType<Page["getByRole"]>) => { await d.getByLabel("Minutes").fill("120"); await d.getByLabel("What you worked on").fill("Guitar") }],
  ] as const) {
    await bob.getByRole("button", { name: new RegExp(`^${slot.replace("/", "\\/")}`) }).click()
    const drawer = bob.getByRole("dialog", { name: slot })
    await fill(drawer)
    await drawer.getByRole("button", { name: "Mark done" }).click()
    await expect(drawer).toBeHidden({ timeout: SERVER_ACTION_TIMEOUT })
  }
  await expect(bob.getByText("100/100 XP")).toBeVisible()
  // The last one opens the perfect-day page, once; Escape closes it and Today keeps the pencil loop (T-110, criteria 40, 41).
  const perfectDay = bob.getByRole("dialog", { name: "Perfect day" })
  await expect(perfectDay).toContainText("Day 1, all 8 done, 100 XP")
  await expect(perfectDay).toContainText("1-day streak, provisional")
  await bob.keyboard.press("Escape")
  await expect(perfectDay).toHaveCount(0)
  await expect(bob.getByText("All 8 done today")).toHaveCount(1)

  // Signed-out callers never reach the upload route.
  const signedOut = await (await browser.newContext({ ...info.project.use, storageState: { cookies: [], origins: [] } })).request.post("/api/proof", {
    multipart: { taskId: "x", file: { name: "a.jpg", mimeType: "image/jpeg", buffer: Buffer.from("x") } },
    maxRedirects: 0,
  })
  expect(signedOut.status()).toBe(307) // the proxy sends signed-out callers to sign-in before the route runs
  expect(signedOut.headers()["location"]).toContain("/sign-in?next=%2Fapi%2Fproof")

  // M2 stage D1: day 1 is a milestone. Bob checks in on Journey; the celebration appears only after the save.
  await bob.goto("/journey")
  await expect(bob.getByRole("heading", { name: "Day 1 check-in: Baseline" })).toBeVisible()
  await expect(bob.getByRole("listitem", { name: /^Day 1, today, check-in day$/ })).toBeVisible()
  // The same streak as Today said a moment ago, before the day has closed (D-055).
  await expect(bob.getByRole("region", { name: "Journey summary" }).getByRole("status", { name: "1 day streak" })).toHaveText("1-day streak")
  await expect(bob.getByText("Current streak is provisional", { exact: false })).toBeVisible()
  await bob.getByLabel("What did you accomplish?").fill("Set up my goals")
  await bob.getByLabel("What got in the way?").fill("Late start")
  await bob.getByLabel("What progress can you measure?").fill("55 XP on day 1")
  await bob.getByLabel("What will you adjust next?").fill("Start earlier")
  // While a chosen photo is still being prepared, saving waits: it must never save without it (review 18 R2). A large
  // photo on a 20x slower CPU keeps the preparation visible long enough to check.
  const bigPhoto = info.outputPath("big-photo.jpg")
  await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 60 } } }).jpeg().toFile(bigPhoto)
  const cpu = await bob.context().newCDPSession(bob)
  await cpu.send("Emulation.setCPUThrottlingRate", { rate: 20 })
  await bob.locator('input[aria-label="Choose photo"]').setInputFiles(bigPhoto) // private (D2)
  await expect(bob.getByRole("button", { name: "Preparing photo…" })).toBeDisabled()
  await cpu.send("Emulation.setCPUThrottlingRate", { rate: 1 })
  await expect(bob.getByRole("img", { name: "Your photo, ready to send" })).toBeVisible({ timeout: 30_000 })
  await check(bob, info, "journey-checkin")
  // A failed upload keeps every answer for the retry (review 18 R1).
  await bob.route("**/api/proof", (route) => route.fulfill({ status: 502, json: { error: "storage_failed" } }))
  await bob.getByRole("button", { name: "Save check-in" }).click()
  await expect(bob.getByText("Couldn't save the photo. Check your connection and try again.")).toBeVisible()
  await expect(bob.getByLabel("What got in the way?")).toHaveValue("Late start")
  await expect(bob.getByLabel("What will you adjust next?")).toHaveValue("Start earlier")
  await bob.unroute("**/api/proof")
  await bob.getByRole("button", { name: "Save check-in" }).click()
  const unlocked = bob.getByRole("dialog")
  await expect(unlocked).toContainText("Day 1: Baseline")
  await check(bob, info, "journey-checkin-unlocked")
  await unlocked.getByRole("button", { name: "Close" }).first().click()
  await expect(bob.getByRole("heading", { name: "Day 1 check-in: Baseline" })).toHaveCount(0) // done: the form is gone
  const checkinPhoto = bob.getByRole("img", { name: "Your day 1 check-in photo" })
  await expect(checkinPhoto).toBeVisible()
  await expect.poll(() => checkinPhoto.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  const checkinPhotoUrl = (await checkinPhoto.getAttribute("src"))!
  await check(bob, info, "journey")

  // After a check-in, Today's row moves on to the next one (T-110; Trophy's milestone card left Today).
  await bob.goto("/today")
  await expect(bob.getByRole("link", { name: /^Day 7 check-in · First week\s*In 6 days$/ })).toBeVisible()
  await expect(bob.getByRole("link", { name: /^Check in now/ })).toHaveCount(0)

  // From Profile, Bob can always get back to his goals (review R2). The challenge started today, so the dates are fixed.
  await bob.goto("/profile")
  await expect(bob.getByRole("link", { name: "Challenge dates and time zone" })).toHaveCount(0)
  await bob.getByRole("link", { name: "Your goals" }).click()
  await expect(bob).toHaveURL("/challenge/goals")
  await alice.goto("/profile")
  await expect(alice.getByRole("link", { name: "Challenge dates and time zone" })).toHaveCount(0) // started today
  await expect(alice.getByRole("link", { name: "Approve goals" })).toBeVisible()

  // E: Alice's Friends tab shows the squad's story, never Bob's private notes.
  await alice.goto("/friends")
  const feed = alice.getByRole("list", { name: "Squad activity" })
  await expect(feed.getByText("Bob completed 8 tasks", { exact: true })).toBeVisible() // one card per person and day (T-107)
  await feed.getByRole("button", { name: "7 more tasks" }).click()
  const bobTasks = feed.getByRole("list", { name: "Tasks", exact: true })
  for (const task of ["Reflection", "Hydration", "Reading", "Movement"]) await expect(bobTasks.getByText(task, { exact: true })).toBeVisible()
  for (const line of ["Bob's goals were approved", "Your goals were approved", "Bob joined the squad", "You started the squad"]) {
    await expect(feed.getByText(line, { exact: true })).toBeVisible()
  }
  await expect(bobTasks.getByText("+10 XP")).toHaveCount(2) // Reading and Personal growth
  // The shared workout photo shows, loaded, in the card; the private movement photo doesn't show at all (D-026).
  const thumb = feed.getByRole("img", { name: "Bob's Workout photo" })
  await expect(thumb).toBeVisible()
  await expect.poll(() => thumb.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect(feed.getByRole("img", { name: "Bob's Movement photo" })).toHaveCount(0)
  await expect(feed.getByText("Bob reached the day 1 milestone", { exact: true })).toBeVisible()
  await expect(alice.getByText("Late start")).toHaveCount(0) // check-in answers are private to Bob
  expect((await alice.request.get(checkinPhotoUrl)).status()).toBe(404) // and so is the check-in photo, even for the admin

  // Photos are served by /api/photo, which re-checks access on every request (review R1/R2): Alice yes. The feed's copy may
  // stay in her browser but must be asked about every time; the original is never kept (T-110, criteria 23, 24).
  const photoUrl = (await thumb.getAttribute("src"))!
  expect(photoUrl).toMatch(/&size=medium$/)
  const originalUrl = photoUrl.replace("&size=medium", "")
  for (const [url, caching] of [[photoUrl, "private, no-cache"], [originalUrl, "private, no-store"]]) {
    const forAlice = await alice.request.get(url)
    expect([forAlice.status(), forAlice.headers()["content-type"], forAlice.headers()["cache-control"]]).toEqual([200, "image/jpeg", caching])
  }
  await expect(alice.getByText("Small habits compound.")).toHaveCount(0) // Bob's reading takeaway stays private
  await check(alice, info, "friends-feed")

  // M2 stage C: this week's standings. Totals only; Bob leads with 55 XP, Alice (no tasks done) is second.
  await alice.goto("/rankings")
  await expect(alice.getByRole("heading", { name: "Week 1 (this week)" })).toBeVisible()
  await expect(alice.getByText("Provisional", { exact: true })).toBeVisible()
  const ranks = alice.getByRole("list", { name: "Leaderboard rankings" })
  await expect(ranks.getByRole("listitem")).toHaveCount(2)
  await expect(ranks.getByRole("listitem").nth(0)).toContainText("Bob")
  await expect(ranks.getByRole("listitem").nth(0)).toContainText("100")
  await expect(ranks.getByRole("listitem").nth(1)).toContainText("Alice (you)")
  // Her summary card has her own place and XP only: no gap to Bob (D-044).
  await expect(alice.getByRole("region", { name: "Your ranking" })).toHaveText(/^Your week\s*2nd\s*0 XP$/)
  await expect(alice.getByRole("list", { name: "Top 3 rankings" })).toHaveCount(0) // no podium until the week is final
  await expect(alice.getByText("Small habits compound.")).toHaveCount(0) // evidence never appears in rankings
  await check(alice, info, "rankings-week")
  await alice.goto("/friends")

  // Carol, signed in but outside the squad, sees none of it.
  const carol = await personPage(browser, info)
  await signInThroughUi(carol, testEmail("carol"), "Carol", "/friends")
  await expect(carol.getByRole("heading", { name: "No squad yet" })).toBeVisible()
  await expect(carol.getByText("Bob")).toHaveCount(0)
  const signedOutContext = await browser.newContext({ ...info.project.use, storageState: { cookies: [], origins: [] } })
  for (const url of [photoUrl, originalUrl]) {
    expect((await carol.request.get(url)).status()).toBe(404) // an outsider gets nothing, even with the exact link
    expect((await signedOutContext.request.get(url, { maxRedirects: 0 })).status()).toBe(307) // signed out: sent to sign-in before the route runs
  }
  await check(carol, info, "friends-no-squad")

  // M2 stage B: day 1 closes at midnight (the closure job, run here with a later clock). Bob's perfect day is posted
  // (provisional for 24 hours); ONE summary says how many had one, and tells Alice alone what she missed (T-113).
  expect(closeDaysFor(bobEmail)).toBe(1)
  await alice.reload()
  await expect(feed.getByText("Bob had a perfect day", { exact: true })).toBeVisible()
  await expect(feed.getByText("Day 1 · provisional", { exact: true })).toBeVisible()
  await expect(feed.getByText("Day 1 closed", { exact: true })).toBeVisible()
  await expect(feed.getByText("1 of 2 had a perfect day", { exact: true })).toBeVisible()
  await expect(feed.getByText("You didn't get to your tasks. Each day is a fresh start.", { exact: true })).toBeVisible()
  await check(alice, info, "friends-day-closed")

  // Bob's Journey: day 1 perfect, a 1-day streak, labeled provisional (criterion 4).
  await bob.goto("/journey")
  await expect(bob.getByRole("listitem", { name: /^Day 1, perfect day/ })).toBeVisible()
  await expect(bob.getByText("Current streak is provisional", { exact: false })).toBeVisible()
  // Plain facts instead of Trophy's streak card (T-110, criterion 47): the running streak, the longest one, consistency.
  const journeySummary = bob.getByRole("region", { name: "Journey summary" })
  await expect(journeySummary.getByRole("status", { name: "1 day streak" })).toHaveText("1-day streak")
  await expect(journeySummary.getByText("Longest streak 1 day", { exact: true })).toBeVisible()
  await expect(journeySummary.getByText("1 of 1 perfect day", { exact: true })).toBeVisible()
  await check(bob, info, "journey-perfect-day")

  // Close the rest of week 1 and let a day pass (test clock): the week is final (M2 stage C).
  expect(closeDaysFor(bobEmail, 8, "00:30:00")).toBe(7) // days 2-8 close
  expect(closeDaysFor(bobEmail, 9, "01:00:00")).toBe(1) // a day later: week 1's results are final
  await alice.goto("/rankings?week=1")
  await expect(alice.getByText("Final", { exact: true })).toBeVisible()
  // No podium any more: the finished week keeps its rows, first place first, with XP per day (T-110, criterion 42).
  await expect(alice.getByRole("list", { name: "Top 3 rankings" })).toHaveCount(0)
  await expect(ranks.getByRole("listitem")).toHaveCount(2)
  await expect(ranks.getByRole("listitem").nth(0)).toContainText(/Place 1.*Bob.*1 perfect day.*100 XP.*Day 1, today, 100 XP so far\. Day 2, upcoming/) // the page keeps the real clock
  await expect(ranks.getByRole("listitem").nth(1)).toContainText(/Place 2.*Alice \(you\)/)
  await expect(alice.getByRole("region", { name: "Your ranking" })).toHaveText(/^Your week\s*2nd\s*0 XP$/)
  await check(alice, info, "rankings-final")
})

test("an admin can find and change a future start date from Profile (review R2)", async ({ page }) => {
  await signInThroughUi(page, testEmail("dana"), "Dana", "/profile")
  await page.getByLabel("Squad name").fill("Early Birds")
  await page.getByRole("button", { name: "Create squad" }).click()
  await expect(page.getByRole("heading", { name: "Early Birds" })).toBeVisible() // the squad exists before setup opens
  await page.goto("/challenge/setup")
  const tomorrow = await page.getByLabel("Day 1").getAttribute("min").then((min) => {
    const d = new Date(`${min}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() + 1)
    return d.toISOString().slice(0, 10)
  })
  await page.getByLabel("Day 1").fill(tomorrow)
  await page.getByRole("button", { name: "Save challenge" }).click()
  await expect(page).toHaveURL("/challenge/rules")
  await page.goto("/profile")
  await page.getByRole("link", { name: "Challenge dates and time zone" }).click()
  await expect(page).toHaveURL("/challenge/setup")
  await expect(page.getByLabel("Day 1")).toHaveValue(tomorrow)
})

test("after day 75, Journey shows the final recap and Today points to it (M2 stage D2)", async ({ browser }, info) => {
  const rhea = await personPage(browser, info)
  const email = testEmail("rhea")
  await signInThroughUi(rhea, email, "Rhea", "/today")
  await seedReadyChallenge(email, "Finished squad")
  finishChallengeFor(email)

  await rhea.goto("/today")
  await expect(rhea.getByRole("heading", { name: "Challenge complete" })).toBeVisible()
  await rhea.getByRole("link", { name: "See your recap" }).click()
  await expect(rhea).toHaveURL("/journey")
  const recap = rhea.getByRole("region", { name: "Your 75 days" })
  await expect(recap).toContainText("Final.")
  await expect(recap).toContainText("0 of 75") // she did nothing: every day closed as missed
  await expect(recap).toContainText("0 of 8")
  await expect(rhea.getByRole("listitem", { name: "Day 75, missed, check-in day" })).toBeVisible()
  await check(rhea, info, "journey-recap")
})
