"use server"

import {
  COMMENT_PAGE_SIZE,
  isReactionKey,
  normalizeReactionCounts,
  validateCommentBody,
  type FeedComment,
  type FeedInteractionSummary,
  type ReactionKey,
} from "@/features/feed/interactions"
import { createClient } from "@/lib/supabase/server"

type RpcError = { code?: string; message?: string }

function mapInteractionError(error: RpcError, invalidMessage: string): string {
  if (error.code === "28000") return "Please sign in again."
  if (error.code === "42501") return "You can't interact with this update anymore."
  if (error.message === "comment_removed") return "That comment was already removed."
  if (error.code === "22023") return invalidMessage
  return "Something went wrong. Please try again."
}

function toSummary(row: Record<string, unknown>, fetchedAt: number): FeedInteractionSummary {
  return {
    eventId: String(row.event_id ?? ""),
    commentCount: typeof row.comment_count === "number" ? row.comment_count : 0,
    reactionCounts: normalizeReactionCounts(row.reaction_counts),
    viewerReaction: isReactionKey(row.viewer_reaction) ? row.viewer_reaction : null,
    fetchedAt,
  }
}

function toComment(row: Record<string, unknown>): FeedComment {
  return {
    id: String(row.id ?? ""),
    body: String(row.body ?? ""),
    createdAt: String(row.created_at ?? ""),
    authorName: String(row.author_name ?? "A former member"),
    authorAvatar: typeof row.author_avatar === "string" ? row.author_avatar : null,
    isMine: Boolean(row.is_mine),
    canDelete: Boolean(row.can_delete),
  }
}

export async function setFeedReaction(
  eventId: string,
  reaction: ReactionKey | null,
): Promise<{ ok: true; summary: FeedInteractionSummary } | { ok: false; error: string }> {
  if (reaction !== null && !isReactionKey(reaction)) {
    return { ok: false, error: "Couldn't save that reaction." }
  }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("set_feed_reaction", {
    p_event_id: eventId,
    p_reaction: reaction,
  })
  if (error || !data || typeof data !== "object") {
    return {
      ok: false,
      error: mapInteractionError(error ?? {}, "Couldn't save that reaction."),
    }
  }
  return { ok: true, summary: toSummary(data as Record<string, unknown>, Date.now()) }
}

export async function listFeedComments(
  eventId: string,
  beforeAt?: string | null,
  beforeId?: string | null,
  pageSize: number = COMMENT_PAGE_SIZE,
): Promise<{ ok: true; comments: FeedComment[]; hasMore: boolean } | { ok: false; error: string }> {
  const safePageSize = Math.min(Math.max(Math.trunc(pageSize), 1), 50)
  if ((beforeAt ?? null) === null !== ((beforeId ?? null) === null)) {
    return { ok: false, error: "Couldn't load earlier comments." }
  }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("list_feed_comments", {
    p_event_id: eventId,
    p_before_at: beforeAt ?? null,
    p_before_id: beforeId ?? null,
    p_page_size: safePageSize,
  })
  if (error) {
    return {
      ok: false,
      error: mapInteractionError(error, "Couldn't load comments."),
    }
  }
  const comments = ((data ?? []) as Record<string, unknown>[]).map(toComment)
  return { ok: true, comments, hasMore: comments.length === safePageSize }
}

export async function postFeedComment(
  eventId: string,
  requestId: string,
  body: string,
): Promise<{ ok: true; comment: FeedComment; commentCount: number; confirmedAt: number } | { ok: false; error: string; code?: string }> {
  const validated = validateCommentBody(body)
  if (!validated.ok) return validated

  const supabase = await createClient()
  const { data, error } = await supabase.rpc("post_feed_comment", {
    p_event_id: eventId,
    p_request_id: requestId,
    p_body: validated.body,
  })
  if (error || !data || typeof data !== "object") {
    const code = error?.message === "comment_removed" ? "comment_removed" : error?.code
    return {
      ok: false,
      code,
      error: mapInteractionError(error ?? {}, "Please write a short comment (up to 500 characters)."),
    }
  }
  const payload = data as { comment?: Record<string, unknown>; comment_count?: unknown }
  if (!payload.comment || typeof payload.comment !== "object") {
    return { ok: false, error: "Something went wrong. Please try again." }
  }
  return {
    ok: true,
    comment: toComment(payload.comment),
    commentCount: typeof payload.comment_count === "number" ? payload.comment_count : 0,
    confirmedAt: Date.now(),
  }
}

export async function removeFeedComment(
  eventId: string,
  commentId: string,
): Promise<{ ok: true; commentCount: number; confirmedAt: number } | { ok: false; error: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("remove_feed_comment", {
    p_event_id: eventId,
    p_comment_id: commentId,
  })
  if (error || typeof data !== "number") {
    return {
      ok: false,
      error: mapInteractionError(error ?? {}, "Couldn't remove that comment."),
    }
  }
  return { ok: true, commentCount: data, confirmedAt: Date.now() }
}
