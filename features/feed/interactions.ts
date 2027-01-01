import type { FeedEvent } from "@/lib/feed/format"

export const FEED_REACTIONS = [
  { key: "clap", emoji: "👏", label: "Clap" },
  { key: "strong", emoji: "💪", label: "Strong" },
  { key: "fire", emoji: "🔥", label: "Fire" },
  { key: "heart", emoji: "❤️", label: "Heart" },
] as const

export type ReactionKey = (typeof FEED_REACTIONS)[number]["key"]
export type ReactionCounts = Partial<Record<ReactionKey, number>>

export const COMMENT_MAX_LENGTH = 500
export const COMMENT_PAGE_SIZE = 20

/** Events members can react to and comment on. The database enforces the same list (private.feed_interaction_event_group). */
const REACTABLE_TYPES = new Set<FeedEvent["type"]>(["task_completed", "perfect_day", "milestone_reached"])
export const isReactable = (event: Pick<FeedEvent, "type">): boolean => REACTABLE_TYPES.has(event.type)

const REACTION_KEYS = new Set<string>(FEED_REACTIONS.map((reaction) => reaction.key))

export interface FeedInteractionSummary {
  eventId: string
  commentCount: number
  reactionCounts: ReactionCounts
  viewerReaction: ReactionKey | null
  fetchedAt?: number
}

export interface FeedComment {
  id: string
  body: string
  createdAt: string
  authorName: string
  /** For <Avatar>; null for the initial, and for a former member */
  authorAvatar: string | null
  isMine: boolean
  canDelete: boolean
}

export interface ReactionState {
  reactionCounts: ReactionCounts
  viewerReaction: ReactionKey | null
}

export function isReactionKey(value: unknown): value is ReactionKey {
  return typeof value === "string" && REACTION_KEYS.has(value)
}

export function normalizeReactionCounts(raw: unknown): ReactionCounts {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  const counts: ReactionCounts = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (isReactionKey(key) && typeof value === "number" && Number.isFinite(value) && value > 0) {
      counts[key] = Math.trunc(value)
    }
  }
  return counts
}

export function emptyInteractionSummary(eventId: string): FeedInteractionSummary {
  return {
    eventId,
    commentCount: 0,
    reactionCounts: {},
    viewerReaction: null,
  }
}

export type UsedReaction = (typeof FEED_REACTIONS)[number] & { count: number; mine: boolean }

/** The short form shown on a photo: only the reactions someone gave, always in the same order. */
export function usedReactions({ reactionCounts, viewerReaction }: ReactionState): UsedReaction[] {
  return FEED_REACTIONS.flatMap((reaction) => {
    const count = reactionCounts[reaction.key] ?? 0
    return count > 0 ? [{ ...reaction, count, mine: reaction.key === viewerReaction }] : []
  })
}

export function previewReaction(state: ReactionState, next: ReactionKey | null): ReactionState {
  const reactionCounts: ReactionCounts = { ...state.reactionCounts }
  if (state.viewerReaction === next) {
    return { reactionCounts, viewerReaction: state.viewerReaction }
  }

  if (state.viewerReaction !== null) {
    const remaining = (reactionCounts[state.viewerReaction] ?? 0) - 1
    if (remaining > 0) {
      reactionCounts[state.viewerReaction] = remaining
    } else {
      delete reactionCounts[state.viewerReaction]
    }
  }

  if (next !== null) {
    reactionCounts[next] = (reactionCounts[next] ?? 0) + 1
  }

  return { reactionCounts, viewerReaction: next }
}

/** Match Postgres char_length() by counting Unicode code points instead of UTF-16 code units. */
export function commentCharCount(text: string): number {
  return Array.from(text).length
}

export function validateCommentBody(raw: string): { ok: true; body: string } | { ok: false; error: string } {
  const body = raw.trim()
  const length = commentCharCount(body)
  if (length < 1) {
    return { ok: false, error: "Write a short comment before posting." }
  }
  if (length > COMMENT_MAX_LENGTH) {
    return { ok: false, error: `Keep comments to ${COMMENT_MAX_LENGTH} characters or fewer.` }
  }
  return { ok: true, body }
}
