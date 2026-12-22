import { describe, expect, it } from "vitest"

import { parseMilestoneFields, parseRoadmapDetails, parseRoadmapStarter, parseTaskFields } from "@/lib/roadmaps/forms"

const details = { name: " Learn to cook ", description: "", start_date: "2030-03-01", end_date: "2030-03-28", time_zone: "UTC" }

describe("parseRoadmapDetails", () => {
  it("trims the name and turns an empty description into null", () => {
    expect(parseRoadmapDetails(details)).toEqual({
      ok: true,
      value: { name: "Learn to cook", description: null, start_date: "2030-03-01", end_date: "2030-03-28", time_zone: "UTC" },
    })
  })

  it("allows a one-day roadmap but refuses an end before the start", () => {
    expect(parseRoadmapDetails({ ...details, end_date: "2030-03-01" }).ok).toBe(true)
    expect(parseRoadmapDetails({ ...details, end_date: "2030-02-28" })).toEqual({ ok: false, error: "The end date can't be before the start date." })
  })

  it("refuses a blank or too-long name, a missing date, an impossible date and a long span", () => {
    expect(parseRoadmapDetails({ ...details, name: "   " }).ok).toBe(false)
    expect(parseRoadmapDetails({ ...details, name: "x".repeat(81) }).ok).toBe(false)
    expect(parseRoadmapDetails({ ...details, description: "x".repeat(1001) }).ok).toBe(false)
    expect(parseRoadmapDetails({ ...details, start_date: undefined }).ok).toBe(false)
    expect(parseRoadmapDetails({ ...details, end_date: "2030-02-30" }).ok).toBe(false)
    expect(parseRoadmapDetails({ ...details, end_date: "2032-03-01" }).ok).toBe(false) // more than 730 days
  })

  it("accepts valid IANA time zones and rejects unknown ones", () => {
    expect(parseRoadmapDetails({ ...details, time_zone: "Europe/London" }).ok).toBe(true)
    expect(parseRoadmapDetails({ ...details, time_zone: "Asia/Tokyo" }).ok).toBe(true)
    expect(parseRoadmapDetails({ ...details, time_zone: "Mars/Olympus" }).ok).toBe(false)
  })
})

describe("parseMilestoneFields", () => {
  it("allows an empty week (unscheduled) and a week inside the roadmap", () => {
    expect(parseMilestoneFields({ title: "Basics", week: "" }, 4)).toEqual({ ok: true, value: { title: "Basics", week: null, notes: null } })
    expect(parseMilestoneFields({ title: "Basics", week: "4", notes: "x" }, 4)).toEqual({ ok: true, value: { title: "Basics", week: 4, notes: "x" } })
  })

  it("refuses a week outside 1..maxWeek, a fraction and a missing title", () => {
    expect(parseMilestoneFields({ title: "Basics", week: "5" }, 4).ok).toBe(false)
    expect(parseMilestoneFields({ title: "Basics", week: "0" }, 4).ok).toBe(false)
    expect(parseMilestoneFields({ title: "Basics", week: "1.5" }, 4).ok).toBe(false)
    expect(parseMilestoneFields({ title: "" }, 4).ok).toBe(false)
  })
})

describe("parseTaskFields", () => {
  it("splits links one per line, ignores blank lines and reads the optional checkbox", () => {
    const result = parseTaskFields({ title: "Read chapter 1", links: "https://example.com/a\n\n  http://example.com/b  ", optional: "on" })
    expect(result).toEqual({
      ok: true,
      value: { title: "Read chapter 1", notes: null, criteria: null, links: ["https://example.com/a", "http://example.com/b"], due_date: null, estimated_minutes: null, optional: true },
    })
  })

  it("refuses non-web links, too many links, a bad due date and minutes outside 1..1440", () => {
    expect(parseTaskFields({ title: "T", links: "javascript:alert(1)" }).ok).toBe(false)
    expect(parseTaskFields({ title: "T", links: Array(11).fill("https://example.com").join("\n") }).ok).toBe(false)
    expect(parseTaskFields({ title: "T", due_date: "tomorrow" }).ok).toBe(false)
    expect(parseTaskFields({ title: "T", estimated_minutes: "0" }).ok).toBe(false)
    expect(parseTaskFields({ title: "T", estimated_minutes: "1441" }).ok).toBe(false)
    expect(parseTaskFields({ title: "T", estimated_minutes: "30", due_date: "2030-03-02" })).toMatchObject({ ok: true, value: { estimated_minutes: 30, due_date: "2030-03-02" } })
  })
})

describe("parseRoadmapStarter", () => {
  const fields = { starter: "study-plan", start_date: "2030-03-04", time_zone: "Asia/Tokyo" }

  it("normalizes the fixed study plan and keeps the chosen local schedule", () => {
    expect(parseRoadmapStarter({ ...fields, json: '{"title":"Client supplied"}' })).toMatchObject({
      ok: true,
      value: {
        start_date: "2030-03-04",
        time_zone: "Asia/Tokyo",
        doc: {
          name: "Study Plan",
          duration_days: 14,
          milestones: [
            { start_offset: 0, tasks: [{ day_offset: 0 }, { day_offset: 2 }] },
            { start_offset: 7, tasks: [{ day_offset: 7 }, { day_offset: 12 }] },
          ],
        },
      },
    })
  })

  it("uses a different fixed plan for the personal project starter", () => {
    expect(parseRoadmapStarter({ ...fields, starter: "personal-project" })).toMatchObject({
      ok: true,
      value: { doc: { name: "Personal Project", duration_days: 14 } },
    })
  })

  it("rejects unknown choices and invalid schedules", () => {
    expect(parseRoadmapStarter({ ...fields, starter: "constructor" }).ok).toBe(false)
    expect(parseRoadmapStarter({ ...fields, start_date: "2030-02-30" }).ok).toBe(false)
    expect(parseRoadmapStarter({ ...fields, time_zone: "Mars/Olympus" }).ok).toBe(false)
    expect(parseRoadmapStarter({ ...fields, time_zone: "+05:30" }).ok).toBe(false)
  })
})
