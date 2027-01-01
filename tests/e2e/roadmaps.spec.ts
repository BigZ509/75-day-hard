import { readFileSync } from "node:fs"

import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test"

import { admin, finishChallengeFor } from "./support/admin"
import { signInThroughUi, testEmail } from "./support/auth"
import { expectPhoneRules } from "./support/phone-rules"
import { screenshotPath } from "./support/screenshot-path"
import { seedReadyChallenge } from "./support/seed"

/**
 * T-104 Personal roadmaps on phone viewports, with real accounts: create by hand, import (valid, invalid, duplicate),
 * reschedule, the Today card (incl. a rest day), a finished challenge, another user, and no scoring side effects.
 * Every test signs in its own fresh users, so the projects can share one database.
 */
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: "America/New_York" })

const ZONE = "America/New_York"
const SHOTS = "docs/screenshots/t104"
const FIXTURE = readFileSync("tests/e2e/fixtures/roadmap-sample.json", "utf8")

/** The calendar day `offset` days from today in New York, as YYYY-MM-DD (what the app and its date inputs use). */
function day(offset = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
  const d = new Date(`${today}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}

type PlanDoc = { title: string; milestones: { tasks: { dayOffset: number }[] }[] }

/** The fixture with a per-project title (projects share the database), optionally changed further. */
function plan(info: TestInfo, change: (doc: PlanDoc) => void = () => {}): { name: string; json: string } {
  const doc = JSON.parse(FIXTURE) as PlanDoc
  doc.title = `Sample study plan ${info.project.name}`
  change(doc)
  return { name: doc.title, json: JSON.stringify(doc, null, 2) }
}

async function personPage(browser: Browser, info: TestInfo) {
  const context = await browser.newContext({ ...info.project.use, storageState: { cookies: [], origins: [] }, timezoneId: ZONE })
  return context.newPage()
}

async function check(page: Page, info: TestInfo, name: string) {
  await expectPhoneRules(page)
  await page.screenshot({ path: screenshotPath(`${SHOTS}/${name}-${info.project.name}.png`) })
}

/** A collapsed <details> section on the page, found by its summary text. */
const section = (page: Page, summary: string) => page.locator("details").filter({ has: page.locator("summary", { hasText: summary }) })

/** The links to roadmaps in the /roadmaps list. */
const listed = (page: Page) => page.locator('a[href^="/roadmaps/"]')

/** Opens "Import a JSON plan" on /roadmaps, fills it, and submits. Returns the import form. */
async function submitImport(page: Page, json: string, start: string) {
  await page.goto("/roadmaps")
  const form = section(page, "Import a JSON plan")
  await form.locator("summary").click()
  await form.getByLabel("Or paste the JSON").fill(json)
  await form.getByLabel("Start date").fill(start)
  await expect(form.getByLabel("Time zone")).toHaveValue(ZONE) // the browser's zone, preselected
  await form.getByRole("button", { name: "Import roadmap" }).click()
  return form
}

/** Imports a plan and waits for its page. Returns the new roadmap's id. */
async function importPlan(page: Page, json: string, start: string): Promise<string> {
  await submitImport(page, json, start)
  await expect(page).toHaveURL(/\/roadmaps\/[0-9a-f-]{36}$/, { timeout: 15_000 })
  return page.url().split("/").pop()!
}

/** Row counts the owner has in the scoring tables (XP ledger and squad activity feed), read with the admin client. */
async function scoringRows(roadmapId: string) {
  const { data: roadmap, error } = await admin.from("roadmaps").select("user_id").eq("id", roadmapId).single()
  if (error) throw error
  const count = async (table: string, column: string) => {
    const { count, error: e } = await admin.from(table).select("*", { count: "exact", head: true }).eq(column, roadmap.user_id)
    if (e) throw e
    return count
  }
  return { ledger: await count("point_ledger", "user_id"), events: await count("activity_events", "actor_id") }
}

test.describe("Personal roadmaps (T-104)", () => {
  test.describe.configure({ timeout: 150_000 })

  test("a user without a squad creates a roadmap by hand and ticks a task; another user can't see it", async ({ page, browser }, info) => {
    const name = `Hand-made plan ${info.project.name}`
    let id = ""

    await test.step("create the roadmap, a milestone and a task", async () => {
      await signInThroughUi(page, testEmail("rory"), "Rory", "/roadmaps") // no squad, no challenge
      await expect(page.getByText("No roadmaps yet.")).toBeVisible()
      const create = section(page, "Create from scratch")
      await create.locator("summary").click()
      await create.getByLabel("Name").fill(name)
      await expect(create.getByLabel("Start date")).toHaveValue(day(0))
      await create.getByLabel("End date").fill(day(27))
      await create.getByRole("button", { name: "Create roadmap" }).click()
      await expect(page).toHaveURL(/\/roadmaps\/[0-9a-f-]{36}$/, { timeout: 15_000 })
      id = page.url().split("/").pop()!
      await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible()
      await expect(page.getByText("Week 1 of 4")).toBeVisible()

      const milestone = section(page, "Add a milestone")
      await milestone.locator("summary").click()
      await milestone.getByLabel("Title").fill("Getting started")
      await milestone.getByLabel(/^Week/).fill("1")
      await milestone.getByRole("button", { name: "Add milestone" }).click()
      await expect(page.getByRole("heading", { name: "Week 1 · Getting started", level: 3 })).toBeVisible()

      const task = section(page, "Add a task")
      await task.locator("summary").click()
      await task.getByLabel("Title").fill("Write the outline")
      await task.getByLabel("Due date (optional)").fill(day(0))
      await task.getByRole("button", { name: "Add task" }).click()
      await expect(page.locator("#today").getByRole("checkbox", { name: /Write the outline/ })).toBeVisible()
      await expect(page.getByText("0 of 1 required tasks done (0%)")).toBeVisible()
    })

    await test.step("tick it: progress changes and survives a reload; untick it", async () => {
      const box = page.locator("#today").getByRole("checkbox", { name: /Write the outline/ })
      await box.check()
      await expect(page.getByText("1 of 1 required tasks done (100%)")).toBeVisible()
      await page.reload()
      await expect(page.locator("#today").getByRole("checkbox", { name: /Write the outline/ })).toBeChecked()
      await expect(page.getByText("1 of 1 required tasks done (100%)")).toBeVisible()
      await page.locator("#today").getByRole("checkbox", { name: /Write the outline/ }).uncheck()
      await expect(page.getByText("0 of 1 required tasks done (0%)")).toBeVisible()
      await page.reload()
      await expect(page.locator("#today").getByRole("checkbox", { name: /Write the outline/ })).not.toBeChecked()
    })

    await test.step("another user gets not-found for it and doesn't see it in their list", async () => {
      const other = await personPage(browser, info)
      await signInThroughUi(other, testEmail("sky"), "Sky", "/roadmaps")
      await expect(other.getByText("No roadmaps yet.")).toBeVisible()
      await expect(listed(other)).toHaveCount(0)
      await other.goto(`/roadmaps/${id}`)
      await expect(other.getByText("This page could not be found.")).toBeVisible()
      await expect(other.getByText(name)).toHaveCount(0)
      await other.context().close()
    })
  })

  test("import a plan; invalid and duplicate imports create nothing; move an overdue task to today", async ({ page }, info) => {
    const { name, json } = plan(info)

    await test.step("import the fixture from a file, starting 2 days ago", async () => {
      await signInThroughUi(page, testEmail("ira"), "Ira", "/roadmaps")
      const form = section(page, "Import a JSON plan")
      await form.locator("summary").click()
      await form.getByLabel("JSON file (optional)").setInputFiles({ name: "roadmap-sample.json", mimeType: "application/json", buffer: Buffer.from(json) })
      await expect(form.getByLabel("Or paste the JSON")).toHaveValue(json) // the file is read into the text box
      await form.getByLabel("Start date").fill(day(-2))
      await form.getByRole("button", { name: "Import roadmap" }).click()
      await expect(page).toHaveURL(/\/roadmaps\/[0-9a-f-]{36}$/, { timeout: 15_000 })
    })

    await test.step("the roadmap page shows overdue, today and upcoming tasks, and the milestones", async () => {
      await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible()
      await expect(page.getByText("Week 1 of 2")).toBeVisible()
      await expect(page.getByText("0 of 5 required tasks done (0%)")).toBeVisible() // optional and preparation don't count
      await expect(page.locator("#overdue").getByRole("checkbox")).toHaveCount(1)
      await expect(page.locator("#overdue").getByRole("checkbox", { name: /Read the course overview/ })).toBeVisible()
      await expect(page.locator("#today").getByRole("checkbox")).toHaveCount(1)
      await expect(page.locator("#today").getByRole("checkbox", { name: /Complete practice set 1/ })).toBeVisible()
      await expect(page.locator("#upcoming").getByRole("checkbox", { name: /Summarize chapter 2/ })).toBeVisible()
      for (const heading of ["Week 1 · Foundations", "Week 2 · Practice", "Preparation"]) {
        await expect(page.getByRole("heading", { name: heading, level: 3 })).toBeVisible()
      }
      await expect(page.getByRole("link", { name: "https://example.com/overview" })).toHaveAttribute("rel", "noopener noreferrer")
      await check(page, info, "roadmap-detail")
    })

    await test.step("the list shows it", async () => {
      await page.goto("/roadmaps")
      await expect(listed(page)).toHaveCount(1)
      await expect(listed(page)).toContainText(name)
      await check(page, info, "roadmaps-list")
    })

    await test.step("bad JSON and an out-of-range dayOffset show the errors and create nothing", async () => {
      const broken = await submitImport(page, "{ not json", day(0))
      await expect(broken.getByText("Not valid JSON")).toBeVisible()
      const outOfRange = plan(info, (doc) => {
        doc.title = `${doc.title} (bad)`
        doc.milestones[0].tasks[0].dayOffset = 14 // durationDays is 14, so the last day is offset 13
      })
      await broken.getByLabel("Or paste the JSON").fill(outOfRange.json)
      await broken.getByRole("button", { name: "Import roadmap" }).click()
      await expect(broken.getByText("milestones[0].tasks[0].dayOffset must be between 0 and 13")).toBeVisible()
      await expect(page).toHaveURL("/roadmaps")
      await check(page, info, "roadmap-import-errors")
      await page.reload()
      await expect(listed(page)).toHaveCount(1)
    })

    await test.step("importing the same plan again is refused as a duplicate", async () => {
      const again = await submitImport(page, json, day(0))
      await expect(again.getByText("You already imported this roadmap. Archive the existing one to import it again.")).toBeVisible()
      await page.reload()
      await expect(listed(page)).toHaveCount(1)
    })

    await test.step("Move to today takes an overdue task out of Overdue and lists it under Today", async () => {
      await listed(page).click()
      await page.locator("#overdue").getByRole("button", { name: "Move to today" }).click()
      await expect(page.locator("#overdue")).toHaveCount(0)
      await expect(page.locator("#today").getByRole("checkbox")).toHaveCount(2)
      await expect(page.locator("#today").getByRole("checkbox", { name: /Read the course overview/ })).toBeVisible()
      await page.reload()
      await expect(page.locator("#overdue")).toHaveCount(0)
      await expect(page.locator("#today").getByRole("checkbox", { name: /Read the course overview/ })).toBeVisible()
    })
  })

  test("dates that would strand a milestone are refused; an archived roadmap is read-only until unarchived", async ({ page }, info) => {
    const { json } = plan(info)
    const overview = () => page.locator("#overdue").getByRole("checkbox", { name: /Read the course overview/ })
    const editors = ["Edit task", "Edit milestone", "Add a milestone", "Add a task", "Edit details"]

    await test.step("an end date before week 2 is refused with a message, and the dates stay as they were", async () => {
      await signInThroughUi(page, testEmail("ada"), "Ada", "/roadmaps")
      await importPlan(page, json, day(-2)) // 14 days: day(-2)..day(11), two weeks
      const details = section(page, "Edit details")
      await details.locator("summary").click()
      await details.getByLabel("End date").fill(day(4)) // 7 days: the week-2 milestone would be outside
      await details.getByRole("button", { name: "Save details" }).click()
      await expect(details.getByText("Some milestones or tasks fall outside these dates. Move or edit them first.")).toBeVisible()
      await page.reload()
      await expect(page.getByText("Week 1 of 2")).toBeVisible()
      await section(page, "Edit details").locator("summary").click()
      await expect(section(page, "Edit details").getByLabel("End date")).toHaveValue(day(11))
    })

    await test.step("archived: a note, disabled checkboxes, and no editors, add forms or Move to today", async () => {
      await page.getByRole("button", { name: "Archive", exact: true }).click()
      await expect(page.getByRole("button", { name: "Unarchive" })).toBeVisible({ timeout: 15_000 }) // slow under 4 parallel projects
      await expect(page.getByText("Archived. Unarchive to make changes.")).toBeVisible()
      const boxes = await page.getByRole("checkbox").all()
      expect(boxes.length).toBeGreaterThan(0)
      for (const box of boxes) await expect(box).toBeDisabled()
      await expect(page.getByRole("button", { name: "Move to today" })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Show on Today" })).toHaveCount(0)
      for (const summary of editors) await expect(page.locator("summary", { hasText: summary })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Delete roadmap" })).toBeVisible()
      await page.evaluate(() => window.scrollTo(0, 0)) // the screenshot shows the note
      await check(page, info, "roadmap-archived")
    })

    await test.step("unarchived: the controls are back", async () => {
      await page.getByRole("button", { name: "Unarchive" }).click()
      await expect(page.getByRole("button", { name: "Archive", exact: true })).toBeVisible({ timeout: 15_000 })
      await expect(page.getByText("Archived. Unarchive to make changes.")).toHaveCount(0)
      await expect(overview()).toBeEnabled()
      await expect(page.getByRole("button", { name: "Move to today" })).toBeVisible()
      await expect(page.getByRole("button", { name: "Show on Today" })).toBeVisible()
      for (const summary of editors) await expect(page.locator("summary", { hasText: summary }).first()).toBeVisible()
    })
  })

  test("the Today card shows today's tasks, ticks them, links to overdue, shows a rest day, and scores nothing", async ({ page }, info) => {
    const { name, json } = plan(info)
    const email = testEmail("tess")
    let id = ""
    let before = { ledger: 0 as number | null, events: 0 as number | null }

    await test.step("import the plan and show it on Today", async () => {
      await signInThroughUi(page, email, "Tess", "/today")
      await seedReadyChallenge(email, "Roadmap squad")
      id = await importPlan(page, json, day(-2))
      await page.getByRole("button", { name: "Show on Today" }).click()
      await expect(page.getByRole("button", { name: "Remove from Today" })).toBeVisible({ timeout: 15_000 }) // slow under 4 parallel projects
      before = await scoringRows(id)
    })

    const card = page.locator('section[aria-labelledby="roadmap-card"]').filter({ hasText: "Personal roadmap" })

    await test.step("Today shows the card last, with the name, the week and today's task", async () => {
      await page.goto("/today")
      await expect(page.getByText("Day 1 of 75")).toBeVisible() // the challenge is still there, first
      await expect(card).toBeVisible()
      await expect(card.getByRole("heading", { name: `${name} · Week 1`, level: 2 })).toBeVisible()
      await expect(card.getByText("Foundations")).toBeVisible()
      await expect(card.getByRole("link", { name: new RegExp(name) })).toHaveAttribute("href", `/roadmaps/${id}`) // the header is the link (T-105, D10)
      await expect(card.getByRole("checkbox")).toHaveCount(1)
      await expect(card.getByRole("checkbox", { name: /Complete practice set 1/ })).not.toBeChecked()
      expect(await card.evaluate((el) => el.nextElementSibling === null)).toBe(true)
      await card.scrollIntoViewIfNeeded()
      await check(page, info, "today-roadmap-card")
    })

    await test.step("ticking on the card is saved", async () => {
      await card.getByRole("checkbox", { name: /Complete practice set 1/ }).check()
      await expect(card.getByText("Weekly progress: 1/3")).toBeVisible()
      await page.reload()
      await expect(card.getByRole("checkbox", { name: /Complete practice set 1/ })).toBeChecked()
    })

    await test.step("no XP and no squad feed events from roadmap ticks", async () => {
      expect(await scoringRows(id)).toEqual(before)
    })

    await test.step("Review overdue tasks opens the roadmap at #overdue", async () => {
      await card.getByRole("link", { name: "1 overdue task · Review" }).click()
      await expect(page).toHaveURL(`/roadmaps/${id}#overdue`)
      await expect(page.locator("#overdue").getByRole("checkbox", { name: /Read the course overview/ })).toBeVisible()
    })

    await test.step("rescheduling today's task to tomorrow makes today a rest day, on the page and the card", async () => {
      const milestones = page.getByRole("region", { name: "Milestones" })
      await milestones.locator("summary", { hasText: "Completed (1)" }).click()
      const task = milestones.getByRole("listitem").filter({ has: page.getByRole("checkbox", { name: /Complete practice set 1/ }) })
      await task.locator("summary", { hasText: "Edit task" }).click()
      await task.getByLabel("Due date", { exact: true }).fill(day(1))
      await task.getByRole("button", { name: "Save task" }).click()
      await expect(page.locator("#today").getByText("Rest day. Nothing scheduled today.")).toBeVisible()

      await page.goto("/today")
      await expect(card.getByText("Rest day. Nothing scheduled today.")).toBeVisible()
      await expect(card.getByRole("checkbox")).toHaveCount(0)
      await expect(card.getByRole("link", { name: "1 overdue task · Review" })).toBeVisible()
      await card.scrollIntoViewIfNeeded()
      await check(page, info, "today-roadmap-rest-day")
      expect(await scoringRows(id)).toEqual(before)
    })
  })

  test("chooses a starter or switches to a saved roadmap from Today", async ({ page }, info) => {
    const { name, json } = plan(info)
    const email = testEmail("picker")
    await signInThroughUi(page, email, "Picker", "/today")
    await seedReadyChallenge(email, "Roadmap picker squad")

    const openPicker = async (name: string) => {
      await page.getByRole("button", { name }).click()
      const picker = page.getByRole("dialog", { name: "Choose a roadmap" })
      await expect(picker).toBeVisible()
      return picker
    }
    const card = page.locator('section[aria-labelledby="roadmap-card"]').filter({ hasText: "Personal roadmap" })

    await page.goto("/today")
    await expect(page.getByText("Day 1 of 75")).toBeVisible()
    const starterPicker = await openPicker("Choose a roadmap")
    await expect(starterPicker.getByText("No saved roadmaps yet.")).toBeVisible()
    await starterPicker.getByRole("radio", { name: /Study Plan/ }).check()
    await expect(starterPicker.getByLabel("Start date")).toHaveValue(day())
    await check(page, info, "today-roadmap-starter-picker")
    await starterPicker.getByLabel("Start date").fill(day(1))
    await starterPicker.getByRole("button", { name: "Show on Today" }).click()
    await expect(starterPicker).toBeHidden()
    await expect(card.getByRole("heading", { name: /^Study Plan · Starts/ })).toBeVisible()
    await card.getByRole("link", { name: /Study Plan/ }).click() // the header is the link (T-105, D10)
    await expect(page.locator("header").getByRole("button", { name: "Remove from Today" })).toBeVisible()

    const savedId = await importPlan(page, json, day(-2))
    await expect(page.locator("header").getByRole("button", { name: "Show on Today" })).toBeVisible()
    await page.goto("/today")
    const changePicker = await openPicker("Change roadmap")
    await expect(changePicker.getByRole("radio", { name: /Study Plan.*On Today/ })).toBeChecked()
    await check(page, info, "today-roadmap-saved-picker")
    await changePicker.getByRole("radio", { name, exact: true }).check()
    await changePicker.getByRole("button", { name: "Show on Today" }).click()
    await expect(changePicker).toBeHidden()
    await expect(card.getByRole("link", { name: new RegExp(name) })).toHaveAttribute("href", `/roadmaps/${savedId}`)
    await page.reload()
    await expect(card.getByRole("heading", { name: `${name} · Week 1` })).toBeVisible()
    await expectPhoneRules(page)
  })

  test("after the challenge is finished, Today still shows the roadmap card and /roadmaps works", async ({ page }, info) => {
    const { name, json } = plan(info)
    const email = testEmail("finn")
    await signInThroughUi(page, email, "Finn", "/today")
    await seedReadyChallenge(email, "Finished roadmap squad")
    finishChallengeFor(email)

    await importPlan(page, json, day(-2))
    await page.getByRole("button", { name: "Show on Today" }).click()
    await expect(page.getByRole("button", { name: "Remove from Today" })).toBeVisible({ timeout: 15_000 }) // slow under 4 parallel projects

    await page.goto("/today")
    await expect(page.getByRole("heading", { name: "Challenge complete" })).toBeVisible()
    const card = page.locator('section[aria-labelledby="roadmap-card"]').filter({ hasText: "Personal roadmap" })
    await expect(card.getByRole("heading", { name: `${name} · Week 1`, level: 2 })).toBeVisible()
    await expect(card.getByRole("checkbox", { name: /Complete practice set 1/ })).toBeVisible()

    await page.goto("/roadmaps")
    await expect(listed(page)).toHaveCount(1)
    await expect(listed(page)).toContainText(`${name}`)
    await expect(listed(page)).toContainText("On Today")
  })
})
