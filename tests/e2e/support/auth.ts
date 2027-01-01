import { randomUUID } from "node:crypto"

import { expect, type Page } from "@playwright/test"

import { localStack } from "../../support/local-stack"

const { mailpitUrl } = localStack()

/** A unique synthetic address per call, so parallel tests never share an inbox. */
export function testEmail(name: string): string {
  return `${name}-${randomUUID().slice(0, 8)}@example.test`
}

/** The newest sign-in code emailed to `email`, read from the local mail viewer (Mailpit). This is the real email. */
export async function latestCode(email: string, after = 0): Promise<string> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const search = await fetch(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)
    const { messages = [] } = (await search.json()) as { messages?: { ID: string; Created: string }[] }
    const fresh = messages.filter((m) => Date.parse(m.Created) >= after)
    if (fresh.length > 0) {
      const message = (await (await fetch(`${mailpitUrl}/api/v1/message/${fresh[0].ID}`)).json()) as { Text: string }
      const code = message.Text.match(/\b(\d{6})\b/)?.[1]
      if (code) return code
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`No sign-in code arrived for ${email}`)
}

/** Requests a code on /sign-in and waits for the code step. Returns when the email was requested. */
export async function requestCode(page: Page, email: string): Promise<number> {
  const requestedAt = Date.now() - 1000
  await page.getByLabel("Email").fill(email)
  await page.getByRole("button", { name: "Email me a code" }).click()
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible()
  return requestedAt
}

/** The full sign-in a person does: email, the emailed code, and (first time) a name. Ends on the page `next` names. */
export async function signInThroughUi(page: Page, email: string, name: string, next = "/today") {
  await page.goto(`/sign-in?next=${encodeURIComponent(next)}`)
  // Mark the per-device notification step as completed so unrelated specs keep landing straight on Today (T-112).
  const origin = new URL(page.url()).origin
  await page.context().addCookies([{ name: "locked75_push_step_seen", value: "1", url: origin }])
  const requestedAt = await requestCode(page, email)
  await page.getByLabel("6-digit code").fill(await latestCode(email, requestedAt))
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page).toHaveURL(/\/welcome\?/)
  await page.getByLabel("Your name").fill(name)
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page).toHaveURL(new RegExp(`${next.replace(/[/?]/g, "\\$&")}$`))
}
