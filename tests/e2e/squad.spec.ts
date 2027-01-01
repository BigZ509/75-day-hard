import { expect, test, type Browser, type Locator, type TestInfo } from "@playwright/test"

import { admin, sha256 } from "./support/admin"
import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { screenshotPath } from "./support/screenshot-path"

test.use({ storageState: { cookies: [], origins: [] } })

const SHOTS = screenshotPath("docs/screenshots/m1")

/** A separate signed-out browser for another person, with the same phone settings as this project. */
async function personPage(browser: Browser, info: TestInfo) {
  const context = await browser.newContext({ ...info.project.use, storageState: { cookies: [], origins: [] } })
  return context.newPage()
}

test("a long unbroken squad name (60 characters) fits every screen it appears on (final review R2)", async ({ page }) => {
  const name = "W".repeat(60)
  await signInThroughUi(page, testEmail("longname"), "Lee", "/profile")
  await page.getByLabel("Squad name").fill(name)
  await page.getByRole("button", { name: "Create squad" }).click()
  await expect(page.getByRole("heading", { name })).toBeVisible()
  await expectPhoneRules(page)
  await page.goto("/friends")
  await expect(page.getByRole("heading", { name })).toBeVisible()
  await expectPhoneRules(page)
})

/** Visible non-decorative text of each member row (Avatar initials are aria-hidden, so screen readers never hear them). */
const memberRows = (list: Locator) =>
  list.getByRole("listitem").evaluateAll((rows) =>
    rows.map((row) =>
      Array.from(row.children)
        .filter((el) => el.getAttribute("aria-hidden") !== "true")
        .map((el) => el.textContent?.trim() ?? "")
        .join(" "),
    ),
  )

test("two real accounts join one squad by invite link; an outsider can't get in", async ({ page: alice, browser }, info) => {
  const shot = (name: string) => `${SHOTS}/${name}-${info.project.name}.png`

  // Alice: sign in, create the squad, make an invite link.
  await signInThroughUi(alice, testEmail("alice"), "Alice", "/profile")
  await expect(alice.getByRole("heading", { name: "Your squad" })).toBeVisible()
  await expectPhoneRules(alice)
  await alice.getByRole("button", { name: "Create squad" }).scrollIntoViewIfNeeded()
  await alice.screenshot({ path: shot("profile-no-squad") }) // a phone view, not full-page (the fixed tab bar)

  await alice.getByLabel("Squad name").fill("Dawn Patrol")
  await alice.getByRole("button", { name: "Create squad" }).click()
  await expect(alice.getByRole("heading", { name: "Dawn Patrol" })).toBeVisible()
  await expect(alice.getByText("You're the admin")).toBeVisible()
  await alice.getByRole("button", { name: "Create invite link" }).click()
  const link = await alice.getByLabel("Invite link").inputValue()
  const path = new URL(link).pathname
  expect(path).toMatch(/^\/join\/[0-9a-f]{48}$/)
  await expectPhoneRules(alice)
  await alice.getByRole("button", { name: "Copy" }).scrollIntoViewIfNeeded()
  await alice.screenshot({ path: shot("profile-admin-invite") })

  // Bob: opens the link signed out, signs in, comes back to the link, joins.
  const bob = await personPage(browser, info)
  await bob.goto(path)
  await expect(bob.getByRole("heading", { name: "You're invited to a LOCKED75 squad" })).toBeVisible()
  await expect(bob.getByText("Dawn Patrol")).toHaveCount(0) // the link reveals nothing about the squad
  await expectPhoneRules(bob)
  await bob.screenshot({ path: shot("join-signed-out") })
  await expect(bob.getByRole("link", { name: "Sign in to join" })).toHaveAttribute("href", `/sign-in?next=${encodeURIComponent(path)}`)
  await signInThroughUi(bob, testEmail("bob"), "Bob", path)
  await expectPhoneRules(bob)
  await bob.screenshot({ path: shot("join-signed-in") })
  await bob.getByRole("button", { name: "Join squad" }).click()
  // T-112: first-squad invite join continues through optional avatar (Step 3 of 4) and notifications (Step 4 of 4) to Today.
  await expect(bob).toHaveURL(/\/welcome\?setup=1&from=invite&step=avatar/)
  await bob.getByRole("button", { name: "Skip for now" }).click()
  await expect(bob).toHaveURL(/\/welcome\?setup=1&from=invite&step=notifications/)
  await bob.goto("/profile")
  const bobsList = bob.getByRole("list", { name: "Dawn Patrol members" })
  await expect(bobsList.locator('[data-slot="avatar"][aria-hidden="true"]')).toHaveCount(2)
  await expect.poll(() => memberRows(bobsList)).toEqual(["Alice Admin", "Bob (you)"])
  await expect(bob.getByRole("button", { name: "Create invite link" })).toHaveCount(0) // members can't invite
  await expectPhoneRules(bob)
  await bob.screenshot({ path: shot("profile-member") })

  // Alice sees Bob too.
  await alice.reload()
  const alicesList = alice.getByRole("list", { name: "Dawn Patrol members" })
  await expect(alicesList.locator('[data-slot="avatar"][aria-hidden="true"]')).toHaveCount(2)
  await expect.poll(() => memberRows(alicesList)).toEqual(["Alice (you) Admin", "Bob"])

  // Carol: signed in, but a fake link and a used-up link both fail with the same message, and she sees no squad.
  const carol = await personPage(browser, info)
  await signInThroughUi(carol, testEmail("carol"), "Carol", "/profile")
  await carol.goto(`/join/${"0".repeat(48)}`)
  await carol.getByRole("button", { name: "Join squad" }).click()
  await expect(carol.getByRole("alert").filter({ hasText: "This invite link isn't valid" })).toBeVisible()
  await expectPhoneRules(carol)
  await carol.screenshot({ path: shot("join-invalid") })

  const token = path.split("/").pop()!
  await admin.from("group_invites").update({ use_count: 10 }).eq("token_hash", sha256(token)) // all 10 uses taken
  await carol.goto(path)
  await carol.getByRole("button", { name: "Join squad" }).click()
  await expect(carol.getByRole("alert").filter({ hasText: "This invite link isn't valid" })).toBeVisible()
  await carol.goto("/profile")
  await expect(carol.getByRole("heading", { name: "Your squad" })).toBeVisible()
  await expect(carol.getByText("Dawn Patrol")).toHaveCount(0)
})
