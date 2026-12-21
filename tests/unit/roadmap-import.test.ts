import { describe, expect, it } from "vitest"

import { dueDate, importEndDate, isHttpLink, parseRoadmapImport, ROADMAP_LIMITS } from "@/lib/roadmaps/import"

/** A synthetic valid document in the schema-version-1 format: 3 milestones and one preparation item. */
function sampleDoc(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    title: "  Sample study plan  ",
    description: "A generic plan used only in tests.",
    durationDays: 127,
    extraKey: "ignored",
    milestones: [
      {
        title: "Foundations",
        startDayOffset: 0,
        notes: "",
        tasks: [
          {
            title: " Read chapter 1 ",
            dayOffset: 0,
            estimatedMinutes: 45,
            definitionOfDone: "Summary written",
            notes: "Take notes",
            resourceUrls: ["https://example.com/ch1", "  "],
            optional: false,
            color: "ignored",
          },
          { title: "Bonus exercise", optional: true },
        ],
      },
      { title: "Practice", startDayOffset: 7, tasks: [{ title: "Solve 5 problems", dayOffset: 9 }] },
      { title: "Review", startDayOffset: 120 },
    ],
    preparation: [{ title: "Set up a notebook", description: "Any notebook works", resourceUrls: ["http://example.org"] }],
  }
}

/** sampleDoc with one change applied, as JSON text. */
// `any` on purpose: the changes write deliberately invalid values (wrong types, deleted keys) into nested JSON.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function sample(change: (doc: Record<string, any>) => void = () => {}): string {
  const doc = sampleDoc()
  change(doc)
  return JSON.stringify(doc)
}

function errorsOf(text: string): string[] {
  const result = parseRoadmapImport(text)
  if (result.ok) throw new Error("expected the import to fail")
  return result.errors
}

const task = (overrides: Record<string, unknown>) => ({
  notes: null,
  criteria: null,
  links: [],
  day_offset: null,
  estimated_minutes: null,
  optional: false,
  ...overrides,
})

describe("parseRoadmapImport", () => {
  it("normalizes a valid document into the import_roadmap shape", () => {
    expect(parseRoadmapImport(sample())).toEqual({
      ok: true,
      doc: {
        name: "Sample study plan",
        description: "A generic plan used only in tests.",
        duration_days: 127,
        milestones: [
          {
            title: "Foundations",
            notes: null,
            start_offset: 0,
            tasks: [
              task({
                title: "Read chapter 1",
                notes: "Take notes",
                criteria: "Summary written",
                links: ["https://example.com/ch1"],
                day_offset: 0,
                estimated_minutes: 45,
              }),
              task({ title: "Bonus exercise", optional: true }),
            ],
          },
          { title: "Practice", notes: null, start_offset: 7, tasks: [task({ title: "Solve 5 problems", day_offset: 9 })] },
          { title: "Review", notes: null, start_offset: 120, tasks: [] },
          {
            title: "Preparation",
            notes: null,
            start_offset: null,
            tasks: [
              task({ title: "Set up a notebook", notes: "Any notebook works", links: ["http://example.org"], optional: true }),
            ],
          },
        ],
      },
    })
  })

  it("adds no Preparation milestone when there are no preparation items", () => {
    const result = parseRoadmapImport(sample((doc) => delete doc.preparation))
    expect(result.ok && result.doc.milestones.map((m) => m.title)).toEqual(["Foundations", "Practice", "Review"])
  })

  it("rejects text that is not JSON, or not an object", () => {
    expect(parseRoadmapImport("{ title: ")).toEqual({ ok: false, errors: ["Not valid JSON"] })
    expect(errorsOf("[]")).toEqual(["The roadmap must be a JSON object"])
  })

  it("requires schemaVersion 1", () => {
    expect(errorsOf(sample((doc) => delete doc.schemaVersion))).toEqual(["schemaVersion is required and must be 1"])
    expect(errorsOf(sample((doc) => (doc.schemaVersion = 2)))).toEqual(["schemaVersion must be 1"])
  })

  it("requires a title within the length limit", () => {
    expect(errorsOf(sample((doc) => delete doc.title))).toEqual(["title is required and must be text"])
    expect(errorsOf(sample((doc) => (doc.title = "x".repeat(ROADMAP_LIMITS.nameMax + 1))))).toEqual([
      "title must be at most 80 characters",
    ])
  })

  it("requires durationDays to be a whole number from 1 to 730", () => {
    const range = "durationDays must be between 1 and 730"
    expect(errorsOf(sample((doc) => (doc.durationDays = 0)))).toEqual([range])
    expect(errorsOf(sample((doc) => (doc.durationDays = 731)))).toEqual([range])
    expect(errorsOf(sample((doc) => (doc.durationDays = 10.5)))).toEqual(["durationDays must be a whole number"])
  })

  it("keeps day offsets inside the roadmap's duration", () => {
    expect(errorsOf(sample((doc) => (doc.milestones[1].tasks[0].dayOffset = 127)))).toEqual([
      "milestones[1].tasks[0].dayOffset must be between 0 and 126",
    ])
    expect(errorsOf(sample((doc) => (doc.milestones[2].startDayOffset = -1)))).toEqual([
      "milestones[2].startDayOffset must be between 0 and 126",
    ])
    expect(errorsOf(sample((doc) => delete doc.milestones[2].startDayOffset))).toEqual([
      "milestones[2].startDayOffset must be a whole number",
    ])
  })

  it("requires estimatedMinutes to be a whole number from 1 to 1440", () => {
    expect(errorsOf(sample((doc) => (doc.milestones[0].tasks[0].estimatedMinutes = 12.5)))).toEqual([
      "milestones[0].tasks[0].estimatedMinutes must be a whole number",
    ])
    expect(errorsOf(sample((doc) => (doc.milestones[0].tasks[0].estimatedMinutes = 1441)))).toEqual([
      "milestones[0].tasks[0].estimatedMinutes must be between 1 and 1440",
    ])
  })

  it("allows at most 10 resource links per task", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => `https://example.com/${i}`)
    expect(errorsOf(sample((doc) => (doc.milestones[0].tasks[0].resourceUrls = eleven)))).toEqual([
      "milestones[0].tasks[0].resourceUrls must have at most 10 links",
    ])
  })

  it("requires optional to be a boolean when present", () => {
    expect(errorsOf(sample((doc) => (doc.milestones[0].tasks[1].optional = "yes")))).toEqual([
      "milestones[0].tasks[1].optional must be true or false",
    ])
  })

  it("rejects an empty task title and names its path", () => {
    expect(errorsOf(sample((doc) => (doc.milestones[1].tasks[0].title = "   ")))).toEqual([
      "milestones[1].tasks[0].title must not be empty",
    ])
    expect(errorsOf(sample((doc) => (doc.preparation[0].title = "")))).toEqual(["preparation[0].title must not be empty"])
  })

  it("collects errors from several places, each naming its path", () => {
    const text = sample((doc) => {
      doc.title = ""
      doc.milestones[0].title = ""
      doc.milestones[0].tasks[0].notes = 5
    })
    expect(errorsOf(text)).toEqual([
      "title must not be empty",
      "milestones[0].title must not be empty",
      "milestones[0].tasks[0].notes must be text",
    ])
  })

  it("counts the Preparation milestone toward the 104-milestone limit", () => {
    const milestones = Array.from({ length: 104 }, () => ({ title: "Step", startDayOffset: 0 }))
    expect(parseRoadmapImport(sample((doc) => ((doc.milestones = milestones), delete doc.preparation))).ok).toBe(true)
    expect(errorsOf(sample((doc) => (doc.milestones = milestones)))).toEqual([
      "milestones must have between 1 and 104 entries, including preparation",
    ])
  })

  it("stops after 10 errors", () => {
    const tasks = Array.from({ length: 30 }, () => ({ title: "" }))
    expect(errorsOf(sample((doc) => (doc.milestones[0].tasks = tasks)))).toHaveLength(10)
  })

  // T-104 exercise (handoffs/T-104/02-exercise.claude.md), AGENT-AUTHORED: written by Claude on the owner's instruction
  // (2026-12-20); the owner's own learning checkpoint for this exercise is deferred.
  it("rejects resource links that aren't http(s), in tasks and in preparation", () => {
    expect(errorsOf(sample((doc) => (doc.milestones[0].tasks[0].resourceUrls = ["javascript:alert(1)"])))).toEqual([
      "milestones[0].tasks[0].resourceUrls[0] must start with http:// or https://",
    ])
    expect(errorsOf(sample((doc) => (doc.preparation[0].resourceUrls = ["data:text/html,x"])))).toEqual([
      "preparation[0].resourceUrls[0] must start with http:// or https://",
    ])
  })
})

describe("isHttpLink", () => {
  it("accepts http and https links, ignoring the scheme's case", () => {
    expect(isHttpLink("http://example.com")).toBe(true)
    expect(isHttpLink("https://example.com/path?q=1")).toBe(true)
    expect(isHttpLink("HTTPS://EXAMPLE.COM")).toBe(true)
  })
})

describe("importEndDate and dueDate", () => {
  it("ends on the last day of the duration, counting the start date as day 1", () => {
    expect(importEndDate("2030-03-04", 1)).toBe("2030-03-04")
    expect(importEndDate("2030-03-04", 127)).toBe("2030-07-08")
  })

  it("puts offset 0 on the start date", () => {
    expect(dueDate("2030-03-04", 0)).toBe("2030-03-04")
    expect(dueDate("2030-03-04", 126)).toBe("2030-07-08")
  })
})
