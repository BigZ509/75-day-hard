import { expect, test } from "@playwright/test"

import { admin } from "./support/admin"
import { latestCode, requestCode, signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { installFakePushSubscription, permissionRequests } from "./support/push-mock"
import { seedReadyChallenge } from "./support/seed"

test.use({ storageState: { cookies: [], origins: [] } })

test("manifest and app icons load signed out without redirects (T-112 8b)", async ({ playwright, baseURL }) => {
  const signedOut = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  const manifestRes = await signedOut.get("/manifest.webmanifest", { maxRedirects: 0 })
  expect(manifestRes.status()).toBe(200)
  const manifest = await manifestRes.json()
  expect(manifest.display).toBe("standalone")
  expect(manifest.start_url).toBe("/")
  expect(manifest.icons.length).toBeGreaterThanOrEqual(3)

  for (const icon of ["/icon-32.png", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png", "/apple-icon.png"]) {
    const res = await signedOut.get(icon, { maxRedirects: 0 })
    expect(res.status(), icon).toBe(200)
    expect(res.headers()["content-type"], icon).toContain("image/png")
  }
  await signedOut.dispose()
})

test("first visit shows 3 plain intro panels, keeps Skip and sign-in visible, and never returns after finishing", async ({ page }) => {
  await page.goto("/")
  await expect(page).toHaveURL("/start")

  await expect(page.getByRole("heading", { name: "Eight tasks a day" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Skip" })).toBeVisible()
  await expect(page.getByRole("button", { name: "I already have an account" })).toBeVisible()
  expect(await page.textContent("body")).not.toContain("\u2014")
  await expectPhoneRules(page)

  await page.getByRole("button", { name: "Next", exact: true }).click()
  await expect(page.getByRole("heading", { name: "See each other's day" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Skip" })).toBeVisible()
  await expect(page.getByRole("button", { name: "I already have an account" })).toBeVisible()
  expect(await page.textContent("body")).not.toContain("\u2014")
  await expectPhoneRules(page)

  await page.getByRole("button", { name: "Next", exact: true }).click()
  await expect(page.getByRole("heading", { name: "75 days together" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Skip" })).toBeVisible()
  await expect(page.getByRole("button", { name: "I already have an account" })).toBeVisible()
  await expect(page.getByText("Log tasks only when parked.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Get started" })).toBeVisible()
  expect(await page.textContent("body")).not.toContain("\u2014")
  await expectPhoneRules(page)

  await page.getByRole("button", { name: "Get started" }).click()
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fwelcome%3Fsetup%3D1/)

  await page.goto("/")
  await expect(page).toHaveURL(/\/sign-in\?next=%2F/)
  await page.goto("/start")
  await expect(page).toHaveURL("/sign-in")
})

test("Skip and existing account dismiss the intro permanently on this device", async ({ browser }, info) => {
  const skipCtx = await browser.newContext({ ...info.project.use, storageState: { cookies: [], origins: [] } })
  const skipPage = await skipCtx.newPage()
  await skipPage.goto("/")
  await expect(skipPage).toHaveURL("/start")
  await skipPage.getByRole("button", { name: "Skip" }).click()
  await expect(skipPage).toHaveURL(/\/sign-in\?next=%2Fwelcome%3Fsetup%3D1/)
  await skipPage.goto("/")
  await expect(skipPage).toHaveURL(/\/sign-in\?next=%2F/)
  await skipCtx.close()

  const existingCtx = await browser.newContext({ ...info.project.use, storageState: { cookies: [], origins: [] } })
  const existingPage = await existingCtx.newPage()
  await existingPage.goto("/")
  await expect(existingPage).toHaveURL("/start")
  await existingPage.getByRole("button", { name: "I already have an account" }).click()
  await expect(existingPage).toHaveURL("/sign-in")
  await existingPage.goto("/")
  await expect(existingPage).toHaveURL(/\/sign-in\?next=%2F/)
  await existingCtx.close()
})

test("invite from a signed-out phone runs name -> join -> avatar -> notifications -> Today", async ({ page, browser }, info) => {
  await signInThroughUi(page, testEmail("inviter"), "Alice", "/profile")
  await page.getByLabel("Squad name").fill("Onboard Crew")
  await page.getByRole("button", { name: "Create squad" }).click()
  await page.getByRole("button", { name: "Create invite link" }).click()
  const inviteUrl = await page.getByLabel("Invite link").inputValue()
  const invitePath = new URL(inviteUrl).pathname

  const bobCtx = await browser.newContext({ ...info.project.use, storageState: { cookies: [], origins: [] } })
  const bob = await bobCtx.newPage()
  await installFakePushSubscription(bob)
  await bob.goto(invitePath)
  await expect(bob).toHaveURL(invitePath)
  await expect(bob.getByRole("heading", { name: "You're invited to a LOCKED75 squad" })).toBeVisible()
  await bob.getByRole("link", { name: "Sign in to join" }).click()

  const email = testEmail("invited")
  const requestedAt = await requestCode(bob, email)
  await bob.getByLabel("6-digit code").fill(await latestCode(email, requestedAt))
  await bob.getByRole("button", { name: "Sign in", exact: true }).click()

  await expect(bob.getByText("Step 1 of 4")).toBeVisible()
  await bob.getByLabel("Your name").fill("Bob")
  await bob.getByRole("button", { name: "Continue" }).click()

  await expect(bob).toHaveURL(invitePath)
  await bob.getByRole("button", { name: "Join squad" }).click()

  // Post-join: Step 3 of 4 (avatar) -> Step 4 of 4 (notifications) -> Today.
  await expect(bob).toHaveURL(/\/welcome\?setup=1&from=invite&step=avatar/)
  await expect(bob.getByText("Step 3 of 4")).toBeVisible()
  await bob.getByRole("button", { name: "Skip for now" }).click()

  await expect(bob).toHaveURL(/\/welcome\?setup=1&from=invite&step=notifications/)
  await expect(bob.getByText("Step 4 of 4")).toBeVisible()
  await bob.getByRole("button", { name: "Turn on notifications" }).click()
  await expect(bob.getByRole("heading", { name: "Notifications are on" })).toBeVisible()
  await bob.getByRole("button", { name: "Go to Today" }).click()
  await expect(bob).toHaveURL("/today")
  await bobCtx.close()

  const { data: bobProfile } = await admin.from("profiles").select("handle").eq("handle", "Bob").limit(1)
  expect(bobProfile?.length).toBeGreaterThanOrEqual(1)
})

test("push registered on another device or withdrawn permission still shows Turn on / denied on this device", async ({ page }) => {
  // First device turns on push.
  await installFakePushSubscription(page, "https://fcm.googleapis.com/fcm/send/laptop-only")
  await signInThroughUi(page, testEmail("two-dev"), "Casey", "/profile")
  await page.getByLabel("Squad name").fill("Two Device Crew")
  await page.getByRole("button", { name: "Create squad" }).click()
  await expect(page.getByRole("heading", { name: "Two Device Crew" })).toBeVisible()
  await page.getByRole("button", { name: "Turn on push notifications" }).click()
  await expect(page.getByRole("status").filter({ hasText: "Push notifications are on." })).toBeVisible()

  // Simulate opening on a different phone (no local subscription matching laptop-hash).
  await page.reload()
  await page.goto("/welcome?setup=1&step=notifications")
  await expect(page.getByRole("heading", { name: "Turn on notifications" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Notifications are on" })).toHaveCount(0)

  // Other tabs and public pages never redirect to the notification step.
  await page.context().clearCookies({ name: "locked75_push_step_seen" })
  await page.goto("/friends")
  await expect(page).toHaveURL("/friends")
  await page.goto("/sign-in")
  // Signed in, /sign-in leads to Today as usual, and Today asks once on a device that hasn't done this step.
  await expect(page).toHaveURL("/welcome?setup=1&step=notifications")
})

test("permission withdrawn later shows blocked message on the notification step", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: { permission: "denied", requestPermission: async () => "denied" },
    })
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { register: async () => ({}), ready: Promise.resolve({}), getRegistration: async () => null },
    })
    if (!("PushManager" in window)) Object.defineProperty(window, "PushManager", { configurable: true, value: {} })
  })
  await signInThroughUi(page, testEmail("withdrawn"), "Taylor", "/profile")
  await page.getByLabel("Squad name").fill("Withdrawn Crew")
  await page.getByRole("button", { name: "Create squad" }).click()
  await expect(page.getByRole("heading", { name: "Withdrawn Crew" })).toBeVisible()

  await page.goto("/welcome?setup=1&step=notifications")
  await expect(page.getByRole("main").getByRole("alert")).toContainText("blocked")
  await expect(page.getByRole("heading", { name: "Notifications are on" })).toHaveCount(0)
})

test("guided onboarding completes name, inline 12-character avatar, squad, and allowed notifications", async ({ page }) => {
  await installFakePushSubscription(page)
  await page.goto("/")
  await expect(page).toHaveURL("/start")
  await page.getByRole("button", { name: "Next", exact: true }).click()
  await page.getByRole("button", { name: "Next", exact: true }).click()
  await page.getByRole("button", { name: "Get started" }).click()

  const email = testEmail("guided")
  const requestedAt = await requestCode(page, email)
  await page.getByLabel("6-digit code").fill(await latestCode(email, requestedAt))
  await page.getByRole("button", { name: "Sign in", exact: true }).click()

  // Step 1 of 4: Name
  await expect(page.getByText("Step 1 of 4")).toBeVisible()
  await expectPhoneRules(page)
  await page.getByLabel("Your name").fill("Morgan")
  await page.getByRole("button", { name: "Continue" }).click()

  // Step 2 of 4: Avatar grid (optional, none preselected) — leaving and returning resumes at Step 2
  await expect(page.getByText("Step 2 of 4")).toBeVisible()
  const avatarButtons = page.getByRole("group", { name: "Character avatars" }).getByRole("button")
  await expect(avatarButtons).toHaveCount(12)
  await expect(page.getByRole("group", { name: "Character avatars" }).locator('[aria-pressed="true"]')).toHaveCount(0)
  await expectPhoneRules(page)
  await page.goto("/welcome?setup=1")
  await expect(page.getByText("Step 2 of 4")).toBeVisible()
  await page.getByRole("button", { name: "Long Haul" }).click()
  // The choice is saved and shown, and only Continue leads on, also after coming back halfway.
  await expect(page.getByRole("status").filter({ hasText: "Long Haul selected." })).toHaveCount(1)
  await expect(page.getByRole("button", { name: "Long Haul" })).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByText("Step 2 of 4")).toBeVisible()
  await page.getByRole("button", { name: "Continue" }).click()

  // Step 3 of 4: Squad — leaving and returning resumes at Step 3
  await expect(page.getByText("Step 3 of 4")).toBeVisible()
  await expectPhoneRules(page)
  await page.goto("/welcome?setup=1")
  await expect(page.getByText("Step 3 of 4")).toBeVisible()
  await page.getByLabel("Or start a new squad").fill("Morning Crew")
  await page.getByRole("button", { name: "Create squad" }).click()

  // Step 4 of 4: Required notifications (no Skip before attempt; never prompts on load)
  await expect(page.getByText("Step 4 of 4")).toBeVisible()
  await expect(page.getByRole("heading", { name: "Turn on notifications" })).toBeVisible()
  await expect(page.getByRole("button", { name: /Skip/i })).toHaveCount(0)
  await expect(page.getByRole("button", { name: /Later/i })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Continue without notifications" })).toHaveCount(0)
  expect(await permissionRequests(page)).toBe(0)
  await expectPhoneRules(page)

  await page.getByRole("button", { name: "Turn on notifications" }).click()
  await expect(page.getByRole("heading", { name: "Notifications are on" })).toBeVisible()
  expect(await permissionRequests(page)).toBe(1)
  await page.getByRole("button", { name: "Go to Today" }).click()
  await expect(page).toHaveURL("/today")
})

test("a squad member whose onboarding was restarted goes through it again and keeps the squad", async ({ page }) => {
  const email = testEmail("again")
  await installFakePushSubscription(page)
  await signInThroughUi(page, email, "Robin", "/profile")
  const { userId, groupId } = await seedReadyChallenge(email, "Same Squad")
  // What the restart does to a profile. Signing in again then leads to one of the two addresses below.
  const reset = await admin.from("profiles").update({ handle: "Member", avatar: null }).eq("user_id", userId)
  expect(reset.error).toBeNull()

  for (const path of ["/welcome?next=%2Ffriends", "/welcome?next=%2Fwelcome%3Fsetup%3D1"]) {
    await page.goto(path)
    await expect(page.getByText("Step 1 of 3")).toBeVisible()
  }
  await expectPhoneRules(page)
  await page.getByLabel("Your name").fill("Robin")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Step 2 of 3")).toBeVisible()
  await page.getByRole("button", { name: "Night Owl" }).click()
  await expect(page.getByRole("status").filter({ hasText: "Night Owl selected." })).toHaveCount(1)
  await expect(page.getByText("Step 2 of 3")).toBeVisible()
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Step 3 of 3")).toBeVisible()
  await page.getByRole("button", { name: "Turn on notifications" }).click()
  await page.getByRole("button", { name: "Go to Today" }).click()
  await expect(page).toHaveURL("/today")
  await expect(page.getByRole("heading", { level: 1, name: "Day 1 of 75" })).toBeVisible()

  const [{ data: profile }, { data: member }] = await Promise.all([
    admin.from("profiles").select("handle, avatar").eq("user_id", userId).single(),
    admin.from("group_members").select("status, role").eq("user_id", userId).eq("group_id", groupId).single(),
  ])
  expect(profile).toEqual({ handle: "Robin", avatar: "night-owl" })
  expect(member).toEqual({ status: "active", role: "admin" })
})

test("notifications denied shows Try again and Continue without notifications only after an attempt", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: { permission: "default", requestPermission: async () => "denied" },
    })
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { register: async () => ({}), ready: Promise.resolve({}), getRegistration: async () => null },
    })
    if (!("PushManager" in window)) Object.defineProperty(window, "PushManager", { configurable: true, value: {} })
  })
  await signInThroughUi(page, testEmail("deny"), "Riley", "/profile")
  await page.getByLabel("Squad name").fill("Deny Crew")
  await page.getByRole("button", { name: "Create squad" }).click()
  await expect(page.getByRole("heading", { name: "Deny Crew" })).toBeVisible()

  await page.goto("/welcome?setup=1&step=notifications")
  await expect(page.getByLabel("Your name")).toHaveCount(0)
  await expect(page.getByRole("group", { name: "Character avatars" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Continue without notifications" })).toHaveCount(0)
  await page.getByRole("button", { name: "Turn on notifications" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toContainText("blocked")
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible()
  await page.getByRole("button", { name: "Continue without notifications" }).click()
  await expect(page).toHaveURL("/today")
})

test("unsupported browser explains the issue and makes Continue the main button", async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as unknown as { PushManager?: unknown }).PushManager
  })
  await signInThroughUi(page, testEmail("unsup"), "Sam", "/profile")
  await page.getByLabel("Squad name").fill("Unsup Crew")
  await page.getByRole("button", { name: "Create squad" }).click()
  await expect(page.getByRole("heading", { name: "Unsup Crew" })).toBeVisible()

  await page.goto("/welcome?setup=1&step=notifications")
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Friends tab")
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0)
  await page.getByRole("button", { name: "Continue", exact: true }).click()
  await expect(page).toHaveURL("/today")
})

test("iPhone Safari browser shows Add to Home Screen steps before Continue in the browser", async ({ browser }, info) => {
  const ctx = await browser.newContext({
    ...info.project.use,
    storageState: { cookies: [], origins: [] },
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  })
  const page = await ctx.newPage()
  await signInThroughUi(page, testEmail("ios"), "Jordan", "/profile")
  await page.getByLabel("Squad name").fill("Safari Crew")
  await page.getByRole("button", { name: "Create squad" }).click()
  await expect(page.getByRole("heading", { name: "Safari Crew" })).toBeVisible()

  await page.goto("/welcome?setup=1&step=notifications")
  await expect(page.getByRole("heading", { name: "Add to Home Screen" })).toBeVisible()
  await expect(page.getByText("Your name, avatar, and squad are already saved.")).toBeVisible()
  await page.getByRole("button", { name: "Continue in the browser" }).click()
  await expect(page).toHaveURL("/today")
  await ctx.close()
})

test("intro supports keyboard navigation, focus management, announcements, and reduced motion", async ({ browser }, info) => {
  const ctx = await browser.newContext({
    ...info.project.use,
    storageState: { cookies: [], origins: [] },
    reducedMotion: "reduce",
  })
  const page = await ctx.newPage()
  await page.goto("/start")

  await expect(page.locator('[data-frame="photo"], [data-frame="color"]')).toHaveCount(6)

  await page.getByRole("button", { name: "Next", exact: true }).focus()
  await page.keyboard.press("ArrowRight")
  const panel2Heading = page.getByRole("heading", { name: "See each other's day" })
  await expect(panel2Heading).toBeVisible()
  await expect(panel2Heading).toBeFocused()
  await expect(page.getByRole("status")).toContainText("Panel 2 of 3")

  await page.keyboard.press("ArrowLeft")
  const panel1Heading = page.getByRole("heading", { name: "Eight tasks a day" })
  await expect(panel1Heading).toBeVisible()
  await expect(panel1Heading).toBeFocused()
  await ctx.close()
})

test("intro fits 375x667 without scrolling and keeps buttons anchored in the same place across panels", async ({ browser }, info) => {
  const ctx = await browser.newContext({
    ...info.project.use,
    viewport: { width: 375, height: 667 },
    storageState: { cookies: [], origins: [] },
  })
  const page = await ctx.newPage()
  await page.goto("/start")

  const positions: number[] = []
  for (const label of ["Next", "Next", "Get started"]) {
    const mainBox = await page.getByRole("button", { name: label, exact: true }).boundingBox()
    const accountBox = await page.getByRole("button", { name: "I already have an account" }).boundingBox()
    expect(mainBox).not.toBeNull()
    expect(accountBox).not.toBeNull()
    expect(mainBox!.y + mainBox!.height).toBeLessThanOrEqual(667)
    expect(accountBox!.y + accountBox!.height).toBeLessThanOrEqual(667)
    positions.push(Math.round(mainBox!.y))
    if (label !== "Get started") await page.getByRole("button", { name: label, exact: true }).click()
  }
  expect(Math.max(...positions) - Math.min(...positions)).toBeLessThanOrEqual(2)
  await ctx.close()
})

test("the first-day hint points at the frames, and leaves for good after the first task or a tap", async ({ browser }, info) => {
  test.setTimeout(120_000)
  for (const how of ["task", "tap"] as const) {
    const ctx = await browser.newContext({ ...info.project.use, storageState: { cookies: [], origins: [] } })
    const page = await ctx.newPage()
    const email = testEmail(`hint-${how}`)
    await signInThroughUi(page, email, "Sam", "/profile")
    await seedReadyChallenge(email, "Hint Crew")
    await page.goto("/today")
    const hint = page.getByRole("complementary", { name: "First day tip" })
    await expect(hint).toContainText("Tap a frame to finish your first task")
    await expect(page.getByRole("complementary", { name: "Notification reminder" })).toHaveCount(0) // one thing at a time
    await expectPhoneRules(page)
    if (how === "tap") await hint.getByRole("button", { name: "Dismiss hint" }).click()
    else {
      await page.getByRole("button", { name: /^Hydration/ }).click()
      await page.getByRole("button", { name: "I hit my target (no count)" }).click()
      await expect(page.getByText("5/100 XP")).toBeVisible()
    }
    await expect(hint).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole("list", { name: "Today's tasks" })).toBeVisible()
    await expect(page.getByRole("complementary", { name: "Notification reminder" })).toBeVisible()
    await expect(hint).toHaveCount(0)
    await ctx.close()
  }
})
