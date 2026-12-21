import { describe, expect, it } from "vitest"
import { isQuietHours, nextAllowedPushAt, normalizeQuietHours, quietHoursLabel, quietHoursUnsaved } from "../../features/notifications/push-quiet-hours"

describe("quiet hours", () => {
  it("disables on null or equal bounds", () => {
    expect(isQuietHours(new Date("2026-01-01T03:00:00Z"), "America/New_York", null, null)).toBe(false)
    expect(isQuietHours(new Date("2026-01-01T03:00:00Z"), "America/New_York", "22:00", "22:00")).toBe(false)
  })
  it("handles overnight windows and returns first eligible minute", () => {
    const now = new Date("2026-01-01T04:30:32Z") // 23:30 previous day in New York
    expect(isQuietHours(now, "America/New_York", "22:00", "07:00")).toBe(true)
    const next = nextAllowedPushAt(now, "America/New_York", "22:00", "07:00")!
    expect(next.toISOString()).toBe("2026-01-01T12:00:00.000Z")
    expect(next.getTime()).toBeGreaterThan(now.getTime())
    expect(isQuietHours(next, "America/New_York", "22:00", "07:00")).toBe(false)
  })
  it.each(["2026-03-08T06:59:00Z", "2026-11-01T05:59:00Z"])("finds an eligible UTC minute across DST at %s", iso => {
    const now = new Date(iso)
    const next = nextAllowedPushAt(now, "America/New_York", "22:00", "07:00")!
    expect(next.getTime()).toBeGreaterThan(now.getTime())
    expect(next.getUTCSeconds()).toBe(0)
    expect(isQuietHours(next, "America/New_York", "22:00", "07:00")).toBe(false)
  })
  it("rejects half-null and invalid times", () => {
    expect(() => isQuietHours(new Date(), "UTC", "22:00", null)).toThrow()
    expect(() => isQuietHours(new Date(), "UTC", "24:00", "07:00")).toThrow()
  })

  it("normalizes cleared time fields to no quiet hours", () => {
    expect(normalizeQuietHours("", "")).toEqual({ start: null, end: null })
    expect(normalizeQuietHours("  ", null)).toEqual({ start: null, end: null })
    expect(normalizeQuietHours(undefined, undefined)).toEqual({ start: null, end: null })
    expect(normalizeQuietHours(" 22:00 ", "07:00")).toEqual({ start: "22:00", end: "07:00" })
    // Browsers may submit seconds; the database stores minute precision.
    expect(normalizeQuietHours("22:00:00", "07:00:00")).toEqual({ start: "22:00", end: "07:00" })
  })
  it.each([["22:00", ""], ["", "07:00"], ["25:00", "07:00"], ["22:00", "7"]])("rejects quiet hours %s to %s", (start, end) =>
    expect(() => normalizeQuietHours(start, end)).toThrow("invalid_quiet_hours"))
})

describe("quiet hours display", () => {
  it("labels stored quiet hours and treats equal start and end as off", () => {
    expect(quietHoursLabel("22:00:00", "07:00:00")).toBe("22:00–07:00")
    expect(quietHoursLabel("22:00:00", "22:00:00")).toBeNull()
    expect(quietHoursLabel(null, null)).toBeNull()
  })
  it("flags only drafts that would change what is stored", () => {
    const off = { start: null, end: null, timezone: "America/New_York" }
    // The 22:00-07:00 suggestion on a fresh account is not stored yet.
    expect(quietHoursUnsaved(off, { start: "22:00", end: "07:00", timezone: "America/New_York" })).toBe(true)
    // After "Turn off quiet hours" the fields are cleared, so nothing contradicts the saved "off".
    expect(quietHoursUnsaved(off, { start: "", end: "", timezone: "America/New_York" })).toBe(false)
    // Equal start and end saves as no quiet hours, so it matches "off".
    expect(quietHoursUnsaved(off, { start: "09:00", end: "09:00", timezone: "America/New_York" })).toBe(false)
    const on = { start: "22:00:00", end: "07:00:00", timezone: "America/New_York" }
    expect(quietHoursUnsaved(on, { start: "22:00", end: "07:00", timezone: "America/New_York" })).toBe(false)
    expect(quietHoursUnsaved(on, { start: "23:00", end: "07:00", timezone: "America/New_York" })).toBe(true)
    expect(quietHoursUnsaved(on, { start: "22:00", end: "07:00", timezone: "Europe/Paris" })).toBe(true)
  })
  it("flags a half-cleared draft as pending even when quiet hours are off", () => {
    // Saving one cleared field is rejected, so the draft still differs from what is stored and needs the hint.
    const off = { start: null, end: null, timezone: "America/New_York" }
    expect(quietHoursUnsaved(off, { start: "22:00", end: "", timezone: "America/New_York" })).toBe(true)
    expect(quietHoursUnsaved(off, { start: "", end: "07:00", timezone: "America/New_York" })).toBe(true)
    const on = { start: "22:00:00", end: "07:00:00", timezone: "America/New_York" }
    expect(quietHoursUnsaved(on, { start: "", end: "07:00", timezone: "America/New_York" })).toBe(true)
  })
})
