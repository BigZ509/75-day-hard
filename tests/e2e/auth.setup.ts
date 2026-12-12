import { test as setup } from "@playwright/test"

import { signInThroughUi, testEmail } from "./support/auth"
import { seedReadyChallenge } from "./support/seed"

export const SIGNED_IN = "playwright/.auth/member.json"

// One real sign-in (email code from Mailpit) whose session the route tests reuse, fully set up for a challenge
// that starts today. Never signed out by any test.
setup("sign in the shared test member", async ({ page }) => {
  const email = testEmail("member")
  await signInThroughUi(page, email, "Sam Tester")
  await seedReadyChallenge(email) // squad, challenge from today, rules accepted, goals approved
  await page.context().storageState({ path: SIGNED_IN })
})
