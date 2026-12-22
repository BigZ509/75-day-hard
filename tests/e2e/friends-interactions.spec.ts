import { expect, test } from "@playwright/test"
import { createClient } from "@supabase/supabase-js"

import { localStack } from "../support/local-stack"
import { admin } from "./support/admin"
import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { screenshotPath } from "./support/screenshot-path"
import { seedReadyChallenge } from "./support/seed"

const stack = localStack()

test("reacts to and comments on a squadmate's completion without exposing private meal notes", async ({ browser, baseURL }) => {
  test.setTimeout(120_000)
  const authorContext = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  const peerContext = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  try {
    const authorPage = await authorContext.newPage()
    const peerPage = await peerContext.newPage()

    const authorEmail = testEmail("fi-author")
    const peerEmail = testEmail("fi-peer")
    await signInThroughUi(authorPage, authorEmail, "Alice", "/today")
    const { groupId, challengeId, userId: authorId } = await seedReadyChallenge(authorEmail, "Cheer squad")

    await signInThroughUi(peerPage, peerEmail, "Bob", "/profile")
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: peerEmail })
    if (linkError) throw linkError
    const { error: memberError } = await admin
      .from("group_members")
      .insert({ group_id: groupId, user_id: link.user.id, role: "member", status: "active" })
    if (memberError) throw memberError

    // Author completes a real nutrition task with a private meal note.
    const authorLink = await admin.auth.admin.generateLink({ type: "magiclink", email: authorEmail })
    if (authorLink.error) throw authorLink.error
    const authorClient = createClient(stack.url, stack.publicKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const verified = await authorClient.auth.verifyOtp({ email: authorEmail, token: authorLink.data.properties.email_otp, type: "email" })
    if (verified.error) throw verified.error
    expect(verified.data.user?.id).toBe(authorId)
    const { data: tasks, error: todayError } = await authorClient.rpc("get_today", { p_challenge_id: challengeId })
    if (todayError) throw todayError
    const nutrition = (tasks as { id: string; slot_id: string }[]).find((t) => t.slot_id === "nutrition")
    if (!nutrition) throw new Error("Nutrition task missing")
    const privateNote = `Secret salmon bowl ${Date.now()}`
    const { error: completeError } = await authorClient.rpc("complete_task", {
      p_task_id: nutrition.id,
      p_idempotency_key: crypto.randomUUID(),
      p_fields: { note: privateNote },
    })
    if (completeError) throw completeError

    await peerPage.goto("/friends")
    const card = peerPage.getByRole("list", { name: "Squad activity" }).getByRole("listitem").filter({ hasText: "Alice completed nutrition" })
    await expect(card).toBeVisible()
    await expect(peerPage.getByText(privateNote)).toHaveCount(0)

    // React, switch, reload, and verify persistence.
    const clap = card.getByRole("button", { name: /^Clap/ })
    const fire = card.getByRole("button", { name: /^Fire/ })
    await clap.click()
    await expect(clap).toHaveAttribute("aria-pressed", "true")
    await expect(clap).toContainText("1")
    await fire.click()
    await expect(fire).toHaveAttribute("aria-pressed", "true")
    await expect(fire).toContainText("1")
    await expect(clap).toHaveAttribute("aria-pressed", "false")

    // Open comments, wait for initial load, post plain text, verify escaped rendering & reload.
    await card.getByRole("button", { name: /^Comment$/ }).click()
    await expect(card.getByText("No comments yet.")).toBeVisible({ timeout: 15_000 })
    const commentText = "Nice consistency! <b>keep going</b>"
    await card.getByRole("textbox").fill(commentText)
    await card.getByRole("button", { name: "Post" }).click()
    await expect(card.getByText(commentText)).toBeVisible({ timeout: 15_000 })
    await expect(card.getByRole("button", { name: "Comments (1)" })).toBeVisible({ timeout: 15_000 })

    await expectPhoneRules(peerPage)
    await card.scrollIntoViewIfNeeded()
    await peerPage.screenshot({ path: screenshotPath(`docs/screenshots/friends-interactions-${test.info().project.name}.png`) })

    await peerPage.reload()
    const reloadedCard = peerPage.getByRole("list", { name: "Squad activity" }).getByRole("listitem").filter({ hasText: "Alice completed nutrition" })
    await expect(reloadedCard.getByRole("button", { name: /^Fire/ })).toHaveAttribute("aria-pressed", "true")
    await reloadedCard.getByRole("button", { name: "Comments (1)" }).click()
    await expect(reloadedCard.getByText(commentText)).toBeVisible()
    await expect(peerPage.getByText(privateNote)).toHaveCount(0)

    // Author deletes the comment as squad admin.
    await authorPage.goto("/friends")
    const authorCard = authorPage.getByRole("list", { name: "Squad activity" }).getByRole("listitem").filter({ hasText: "You completed nutrition" })
    await authorCard.getByRole("button", { name: "Comments (1)" }).click()
    await expect(authorCard.getByText(commentText)).toBeVisible()
    await authorCard.getByRole("button", { name: "Delete comment" }).click()
    await expect(authorCard.getByText(commentText)).toHaveCount(0)
    await expect(authorCard.getByRole("button", { name: /^Comment$/ })).toBeVisible()
  } finally {
    await authorContext.close()
    await peerContext.close()
  }
})
