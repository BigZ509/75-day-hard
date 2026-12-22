import { expect, test } from "@playwright/test"

import { admin } from "./support/admin"
import { signInThroughUi, testEmail } from "./support/auth"
import { seedReadyChallenge } from "./support/seed"

test("switches tabs with the same navigation, title and usable content", async ({ page }, info) => {
  const measure = process.env.LOCKED75_NAV_TIMINGS === "1"
  if (measure) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 })
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 80,
      downloadThroughput: 1_250_000,
      uploadThroughput: 312_500,
    })
  }

  await page.goto("/today")
  const nav = page.getByRole("navigation", { name: "Main" })
  const main = page.getByRole("main")
  await expect(nav.getByRole("link", { name: "Today" })).toHaveAttribute("aria-current", "page")

  const tabs = [
    { label: "Friends", path: "/friends", ready: main.getByText("No activity yet.").or(main.getByRole("list", { name: "Squad activity" })) },
    { label: "Ranks", path: "/rankings", ready: main.getByRole("navigation", { name: "Week" }) },
    { label: "Journey", path: "/journey", ready: main.getByRole("list", { name: "Challenge calendar" }) },
    { label: "You", path: "/profile", ready: main.getByRole("heading", { name: "Profile", exact: true }) },
  ] as const
  const timings: { tab: string; visit: number; milliseconds: number }[] = []
  for (let visit = 1; visit <= (measure ? 5 : 1); visit++) {
    for (const { label, path, ready } of tabs) {
      const link = nav.getByRole("link", { name: new RegExp(`^${label}(,|$)`) })
      const start = performance.now()
      await link.click()
      await expect(ready).toBeVisible()
      timings.push({ tab: label, visit, milliseconds: Math.round(performance.now() - start) })
      await expect(page).toHaveURL(new RegExp(`${path}$`))
      await expect(main.getByRole("heading", { name: label, exact: true })).toBeVisible()
      await expect(link).toHaveAttribute("aria-current", "page")
      await expect(nav).toBeVisible()
    }
  }

  if (measure) {
    const json = JSON.stringify(timings)
    console.log(`Navigation timings ${info.project.name}: ${json}`)
    await info.attach("navigation-timings", { body: json, contentType: "application/json" })
  }
})

test("does not create Today tasks while browsing other tabs", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  try {
    const page = await context.newPage()
    const email = testEmail("tab-prefetch")
    await signInThroughUi(page, email, "Tab Tester", "/friends")
    const { challengeId, userId } = await seedReadyChallenge(email)
    const countTasks = async () => {
      const { count, error } = await admin
        .from("daily_tasks")
        .select("id", { count: "exact", head: true })
        .eq("challenge_id", challengeId)
        .eq("user_id", userId)
      if (error) throw error
      return count
    }
    expect(await countTasks()).toBe(0)
    await page.goto("/profile")
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Ranks" }).click()
    await expect(page.getByRole("navigation", { name: "Week" })).toBeVisible()
    expect(await countTasks()).toBe(0)

    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Today" }).click()
    await expect.poll(countTasks).toBeGreaterThan(0)
  } finally {
    await context.close()
  }
})
