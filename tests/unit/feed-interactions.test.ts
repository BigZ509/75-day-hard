import { describe, expect, it } from "vitest"

import { previewReaction, usedReactions } from "@/features/feed/interactions"

describe("optimistic feed reactions", () => {
  it("switches the viewer's vote without losing a squadmate's vote", () => {
    expect(previewReaction({ reactionCounts: { clap: 2, heart: 3 }, viewerReaction: "clap" }, "heart")).toEqual({
      reactionCounts: { clap: 1, heart: 4 },
      viewerReaction: "heart",
    })
  })

  it("removes a visible count when the only vote is cleared", () => {
    expect(previewReaction({ reactionCounts: { clap: 1 }, viewerReaction: "clap" }, null)).toEqual({
      reactionCounts: {},
      viewerReaction: null,
    })
  })

  it("keeps the same count if the desired selection has already been applied", () => {
    expect(previewReaction({ reactionCounts: { strong: 4 }, viewerReaction: "strong" }, "strong")).toEqual({
      reactionCounts: { strong: 4 },
      viewerReaction: "strong",
    })
  })
})

describe("reactions on a photo (T-110)", () => {
  it("shows only the ones used, in the usual order, with counts and the viewer's own", () => {
    const used = usedReactions({ reactionCounts: { heart: 1, fire: 3, clap: 0 }, viewerReaction: "heart" })
    expect(used.map(({ key, emoji, label, count, mine }) => [key, emoji, label, count, mine])).toEqual([
      ["fire", "🔥", "Fire", 3, false],
      ["heart", "❤️", "Heart", 1, true],
    ])
  })

  it("shows nothing before the first reaction, and follows a new one and its removal", () => {
    const none = { reactionCounts: {}, viewerReaction: null }
    expect(usedReactions(none)).toEqual([])
    const mine = previewReaction(none, "strong")
    expect(usedReactions(mine)).toMatchObject([{ key: "strong", count: 1, mine: true }])
    expect(usedReactions(previewReaction(mine, null))).toEqual([])
  })
})
