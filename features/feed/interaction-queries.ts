import type { SupabaseClient } from "@supabase/supabase-js"

import {
  isReactionKey,
  normalizeReactionCounts,
  type FeedInteractionSummary,
} from "@/features/feed/interactions"

/** Batch-load reaction and comment counts for visible task completion events. */
export async function getFeedInteractionSummaries(
  supabase: SupabaseClient,
  eventIds: string[],
): Promise<Map<string, FeedInteractionSummary>> {
  const unique = [...new Set(eventIds)].slice(0, 50)
  const map = new Map<string, FeedInteractionSummary>()
  if (unique.length === 0) return map

  const fetchedAt = Date.now()
  try {
    const { data, error } = await supabase.rpc("get_feed_interaction_summaries", {
      p_event_ids: unique,
    })
    if (error) {
      console.error("Feed interactions:", error.message)
      return map
    }
    for (const row of (data ?? []) as Record<string, unknown>[]) {
      const eventId = row.event_id
      if (typeof eventId !== "string") continue
      map.set(eventId, {
        eventId,
        commentCount: typeof row.comment_count === "number" ? row.comment_count : 0,
        reactionCounts: normalizeReactionCounts(row.reaction_counts),
        viewerReaction: isReactionKey(row.viewer_reaction) ? row.viewer_reaction : null,
        fetchedAt,
      })
    }
  } catch (err) {
    console.error("Feed interactions:", err instanceof Error ? err.message : err)
  }

  return map
}
