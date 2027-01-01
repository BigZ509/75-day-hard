import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { refreshTogether } from "@/lib/util/together"

describe("refreshTogether (T-110, criterion 52)", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("refreshes at once for a single event, as before", () => {
    const refresh = vi.fn()
    refreshTogether(refresh).begin()()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it("covers events that arrive together with one refresh, after the last one is read", () => {
    const refresh = vi.fn()
    const together = refreshTogether(refresh)
    const reads = Array.from({ length: 8 }, () => together.begin())
    for (const done of reads.slice(0, -1)) done()
    expect(refresh).not.toHaveBeenCalled()
    reads.at(-1)!()
    expect(refresh).toHaveBeenCalledTimes(1)
    vi.runAllTimers()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it("keeps a steady stream to one refresh per second, and never drops the last event", () => {
    const refresh = vi.fn()
    const together = refreshTogether(refresh)
    for (let i = 0; i < 20; i++) {
      together.begin()()
      vi.advanceTimersByTime(100)
    }
    expect(refresh.mock.calls.length).toBeLessThanOrEqual(3)
    const before = refresh.mock.calls.length
    together.begin()()
    vi.runAllTimers()
    expect(refresh.mock.calls.length).toBe(before + 1)
  })

  it("doesn't wait forever for a read that hangs", () => {
    const refresh = vi.fn()
    const together = refreshTogether(refresh)
    together.begin() // never answers
    together.begin()()
    expect(refresh).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it("does nothing after the screen is gone", () => {
    const refresh = vi.fn()
    const together = refreshTogether(refresh)
    const slow = together.begin()
    together.begin()()
    together.stop()
    vi.runAllTimers()
    expect(refresh).not.toHaveBeenCalled()
    void slow
  })
})
