import type { SupabaseClient } from "@supabase/supabase-js"

import {
  isReactionKey,
  normalizeReactionCounts,
  type FeedInteractionSummary,
} from "@/features/feed/interactions"
import { batches } from "@/lib/util/batches"

/** Reaction and comment counts for the events on screen, in batches of 50 (the function's limit). */
export async function getFeedInteractionSummaries(supabase: SupabaseClient, eventIds: string[]): Promise<Map<string, FeedInteractionSummary>> {
  const maps = await Promise.all(batches([...new Set(eventIds)]).map((ids) => readSummaries(supabase, ids)))
  return new Map(maps.flatMap((map) => [...map]))
}

async function readSummaries(supabase: SupabaseClient, eventIds: string[]): Promise<Map<string, FeedInteractionSummary>> {
  const map = new Map<string, FeedInteractionSummary>()

  const fetchedAt = Date.now()
  try {
    const { data, error } = await supabase.rpc("get_feed_interaction_summaries", {
      p_event_ids: eventIds,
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
