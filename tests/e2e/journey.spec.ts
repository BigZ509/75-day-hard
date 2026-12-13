import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test"

import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"

/**
 * The milestone's user journey with two real accounts (plan criterion 1), grown stage by stage:
 * C: squad, challenge setup, rules, goals, approvals. D: daily tasks and progress. E: the feed, and an outsider.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const SHOTS = "docs/screenshots/m1"

async function personPage(browser: Browser, info: TestInfo) {
  const context = await browser.newContext({ ...info.project.use, storageState: { cookies: [], origins: [] } })
  return context.newPage()
}

async function check(page: Page, info: TestInfo, name: string) {
  await expectPhoneRules(page)
  await page.screenshot({ path: `${SHOTS}/${name}-${info.project.name}.png` })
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
  await signInThroughUi(bob, testEmail("bob"), "Bob", invite)
  await bob.getByRole("button", { name: "Join squad" }).click()
  await expect(bob).toHaveURL("/profile?joined=1") // the join has finished
  await bob.goto("/today")
  await expect(bob.getByText("Waiting for Alice to set it up.")).toBeVisible()
  await check(bob, info, "today-setup-waiting")

  // Alice sets up the challenge (day 1 = today, New York) and accepts the rules.
  await alice.goto("/today")
  await alice.getByRole("link", { name: "Set up the challenge" }).click()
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
  await bob.getByRole("link", { name: "Accept the rules" }).click()
  await bob.getByRole("button", { name: "Accept rules" }).click()
  await bob.getByRole("button", { name: "Send for approval" }).click()
  await expect(bob.getByText("Waiting for Alice to approve.")).toBeVisible()
  await alice.goto("/challenge/approvals")
  await alice.getByRole("button", { name: "Approve Bob's goals" }).click()
  await expect(alice.getByText("No goals are waiting for approval.")).toBeVisible()

  await bob.goto("/challenge/goals")
  await expect(bob.getByRole("status")).toContainText("Approved, in effect from week 1.")
  await alice.goto("/challenge/goals")
  await expect(alice.getByRole("status")).toContainText("self-approved as admin")
  await bob.goto("/today")
  await expect(bob.getByRole("list", { name: "Setup steps" })).toHaveCount(0) // setup done

  // D: Bob's day 1. Eight tasks; the photo slots are locked (D-020).
  await expect(bob.getByText("Day 1 of 75")).toBeVisible()
  await expect(bob.getByTestId("task-status")).toHaveCount(8)
  await expect(bob.getByRole("button", { name: /Workout/ })).toHaveCount(0) // locked rows aren't buttons
  await expect(bob.getByText("Photo proof coming soon · 20 XP")).toBeVisible()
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

  // Hydration: a count.
  await bob.getByRole("button", { name: /^Hydration/ }).click()
  await bob.getByRole("dialog", { name: "Hydration" }).getByLabel("Glasses or bottles").fill("8")
  await bob.getByRole("dialog", { name: "Hydration" }).getByRole("button", { name: "Mark done" }).click()
  await expect(bob.getByText("15/100 XP")).toBeVisible()
  await expect(bob.getByText("Today: 2/8 completed")).toBeVisible()

  // Progress is stored on the server: it survives a reload, and the done rows can't be tapped again.
  await bob.reload()
  await expect(bob.getByText("15/100 XP")).toBeVisible()
  await expect(bob.getByText("Today: 2/8 completed")).toBeVisible()
  await expect(bob.getByRole("button", { name: /^Reading/ })).toHaveCount(0)
  await check(bob, info, "today-after-completion")

  // Alice sees Bob's progress under "Friends today".
  await alice.goto("/today")
  await expect(alice.getByRole("region", { name: "Friends today" }).getByText("2/8 done")).toBeVisible()

  // A long, multi-line entry still leaves "Mark done" reachable inside the drawer (review R3).
  await bob.goto("/today")
  await bob.getByRole("button", { name: /^Reflection/ }).click()
  const reflection = bob.getByRole("dialog", { name: "Reflection" })
  await reflection.getByLabel("Your reflection").fill(Array.from({ length: 10 }, (_, i) => `Line ${i + 1}: ${"x".repeat(38)}`).join("\n"))
  await reflection.getByRole("button", { name: "Mark done" }).click()
  await expect(reflection).toBeHidden()
  await expect(bob.getByText("20/100 XP")).toBeVisible()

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
  for (const line of ["Bob completed Reflection", "Bob completed Hydration", "Bob completed Reading", "Bob's goals were approved", "Your goals were approved", "Bob joined the squad", "You started the squad"]) {
    await expect(feed.getByText(line, { exact: true })).toBeVisible()
  }
  await expect(feed.getByText("+10 XP")).toBeVisible()
  await expect(alice.getByText("Small habits compound.")).toHaveCount(0) // Bob's reading takeaway stays private
  await check(alice, info, "friends-feed")

  // Carol, signed in but outside the squad, sees none of it.
  const carol = await personPage(browser, info)
  await signInThroughUi(carol, testEmail("carol"), "Carol", "/friends")
  await expect(carol.getByRole("heading", { name: "No squad yet" })).toBeVisible()
  await expect(carol.getByText("Bob")).toHaveCount(0)
  await check(carol, info, "friends-no-squad")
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
