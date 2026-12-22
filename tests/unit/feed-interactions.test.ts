import { describe, expect, it } from "vitest"

import { previewReaction } from "@/features/feed/interactions"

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
