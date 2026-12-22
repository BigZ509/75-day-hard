"use client"

import { MessageSquare, Trash2 } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import {
  listFeedComments,
  postFeedComment,
  removeFeedComment,
  setFeedReaction,
} from "@/features/feed/interaction-actions"
import {
  COMMENT_MAX_LENGTH,
  COMMENT_PAGE_SIZE,
  FEED_REACTIONS,
  commentCharCount,
  previewReaction,
  validateCommentBody,
  type FeedComment,
  type FeedInteractionSummary,
  type ReactionKey,
} from "@/features/feed/interactions"
import { formatEventTime } from "@/lib/feed/format"
import { newId } from "@/lib/util/id"
import { cn } from "@/lib/utils"

interface FeedInteractionsProps {
  eventId: string
  initialSummary: FeedInteractionSummary
  timeZone: string
}

function reactionStateKey(summary: FeedInteractionSummary): string {
  const counts = Object.entries(summary.reactionCounts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${v}`)
    .join(",")
  return `${summary.eventId}|${summary.commentCount}|${summary.viewerReaction ?? ""}|${counts}`
}

export function FeedInteractions({ eventId, initialSummary, timeZone }: FeedInteractionsProps) {
  const panelId = useId()
  const [summary, setSummary] = useState<FeedInteractionSummary>(initialSummary)
  const [reactionError, setReactionError] = useState<string | null>(null)
  const reactionSeq = useRef(0)
  const reactionInFlight = useRef(0)
  const commentInFlight = useRef(0)
  const lastReactionConfirmedAt = useRef(initialSummary.fetchedAt ?? 0)
  const lastCommentConfirmedAt = useRef(initialSummary.fetchedAt ?? 0)
  const confirmedRef = useRef<{ reactionCounts: FeedInteractionSummary["reactionCounts"]; viewerReaction: ReactionKey | null }>({
    reactionCounts: initialSummary.reactionCounts,
    viewerReaction: initialSummary.viewerReaction,
  })
  const initialKey = reactionStateKey(initialSummary)
  const lastInitialKey = useRef(initialKey)

  useEffect(() => {
    if (lastInitialKey.current === initialKey) return
    lastInitialKey.current = initialKey
    const fetchedAt = initialSummary.fetchedAt ?? 0
    // Ignore snapshots captured before a confirmed local mutation (e.g. an overlapping LiveSquad refresh).
    const syncReactions = reactionInFlight.current === 0 && fetchedAt > lastReactionConfirmedAt.current
    const syncComments = commentInFlight.current === 0 && fetchedAt > lastCommentConfirmedAt.current
    if (!syncReactions && !syncComments) return
    if (syncReactions) {
      lastReactionConfirmedAt.current = fetchedAt
      confirmedRef.current = {
        reactionCounts: initialSummary.reactionCounts,
        viewerReaction: initialSummary.viewerReaction,
      }
    }
    if (syncComments) {
      lastCommentConfirmedAt.current = fetchedAt
    }
    setSummary((current) => ({
      ...current,
      ...(syncReactions
        ? { reactionCounts: initialSummary.reactionCounts, viewerReaction: initialSummary.viewerReaction }
        : {}),
      ...(syncComments ? { commentCount: initialSummary.commentCount } : {}),
    }))
  }, [initialKey, initialSummary])

  const [open, setOpen] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [comments, setComments] = useState<FeedComment[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [threadError, setThreadError] = useState<string | null>(null)

  const [draft, setDraft] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const pendingDraftRef = useRef<{ body: string; requestId: string } | null>(null)

  const [deletingId, setDeletingId] = useState<string | null>(null)

  const charCount = commentCharCount(draft.trim())
  const commentLabel = summary.commentCount > 0 ? `Comments (${summary.commentCount})` : "Comment"

  async function handleReaction(key: ReactionKey) {
    const next: ReactionKey | null = summary.viewerReaction === key ? null : key
    const preview = previewReaction(summary, next)
    const seq = ++reactionSeq.current
    reactionInFlight.current += 1

    setReactionError(null)
    setSummary((current) => ({
      ...current,
      reactionCounts: preview.reactionCounts,
      viewerReaction: preview.viewerReaction,
    }))

    try {
      const result = await setFeedReaction(eventId, next)
      if (!result.ok) {
        if (seq === reactionSeq.current) {
          setSummary((current) => ({
            ...current,
            reactionCounts: confirmedRef.current.reactionCounts,
            viewerReaction: confirmedRef.current.viewerReaction,
          }))
          setReactionError(result.error)
        }
        return
      }
      if (seq === reactionSeq.current) {
        lastReactionConfirmedAt.current = result.summary.fetchedAt ?? lastReactionConfirmedAt.current
        confirmedRef.current = {
          reactionCounts: result.summary.reactionCounts,
          viewerReaction: result.summary.viewerReaction,
        }
        setSummary((current) => ({
          ...current,
          reactionCounts: result.summary.reactionCounts,
          viewerReaction: result.summary.viewerReaction,
        }))
      }
    } catch {
      if (seq === reactionSeq.current) {
        setSummary((current) => ({
          ...current,
          reactionCounts: confirmedRef.current.reactionCounts,
          viewerReaction: confirmedRef.current.viewerReaction,
        }))
        setReactionError("Couldn't save that reaction. Please try again.")
      }
    } finally {
      reactionInFlight.current = Math.max(0, reactionInFlight.current - 1)
    }
  }

  async function loadInitialComments() {
    setLoading(true)
    setThreadError(null)
    try {
      const result = await listFeedComments(eventId, null, null, COMMENT_PAGE_SIZE)
      if (!result.ok) {
        setThreadError(result.error)
        return
      }
      setComments(result.comments)
      setHasMore(result.hasMore)
      setLoaded(true)
    } catch {
      setThreadError("Couldn't load comments. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  async function handleToggleComments() {
    const nextOpen = !open
    setOpen(nextOpen)
    if (nextOpen && !loaded && !loading) {
      await loadInitialComments()
    }
  }

  async function handleLoadMore() {
    const last = comments[comments.length - 1]
    if (!last || loadingMore) return
    setLoadingMore(true)
    setThreadError(null)
    try {
      const result = await listFeedComments(eventId, last.createdAt, last.id, COMMENT_PAGE_SIZE)
      if (!result.ok) {
        setThreadError(result.error)
        return
      }
      setComments((current) => {
        const seen = new Set(current.map((c) => c.id))
        return [...current, ...result.comments.filter((c) => !seen.has(c.id))]
      })
      setHasMore(result.hasMore)
    } catch {
      setThreadError("Couldn't load earlier comments. Please try again.")
    } finally {
      setLoadingMore(false)
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (submitting) return
    setSubmitError(null)

    const validated = validateCommentBody(draft)
    if (!validated.ok) {
      setSubmitError(validated.error)
      return
    }

    // Reuse the same requestId while retrying identical trimmed text so retries are idempotent.
    if (!pendingDraftRef.current || pendingDraftRef.current.body !== validated.body) {
      pendingDraftRef.current = {
        body: validated.body,
        requestId: newId(),
      }
    }

    const { requestId } = pendingDraftRef.current
    setSubmitting(true)
    commentInFlight.current += 1
    try {
      const result = await postFeedComment(eventId, requestId, validated.body)
      if (!result.ok) {
        if (result.code === "comment_removed" || result.code === "22023") {
          pendingDraftRef.current = null
        }
        setSubmitError(result.error)
        return
      }

      pendingDraftRef.current = null
      lastCommentConfirmedAt.current = result.confirmedAt
      setDraft("")
      setComments((current) => {
        if (current.some((c) => c.id === result.comment.id)) return current
        return [result.comment, ...current]
      })
      setSummary((current) => ({ ...current, commentCount: result.commentCount }))
    } catch {
      setSubmitError("Couldn't post that comment. Please try again.")
    } finally {
      commentInFlight.current = Math.max(0, commentInFlight.current - 1)
      setSubmitting(false)
    }
  }

  async function handleDelete(commentId: string) {
    if (deletingId) return
    setDeletingId(commentId)
    setThreadError(null)
    commentInFlight.current += 1
    try {
      const result = await removeFeedComment(eventId, commentId)
      if (!result.ok) {
        setThreadError(result.error)
        return
      }
      lastCommentConfirmedAt.current = result.confirmedAt
      setComments((current) => current.filter((c) => c.id !== commentId))
      setSummary((current) => ({ ...current, commentCount: result.commentCount }))
    } catch {
      setThreadError("Couldn't remove that comment. Please try again.")
    } finally {
      commentInFlight.current = Math.max(0, commentInFlight.current - 1)
      setDeletingId(null)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {FEED_REACTIONS.map(({ key, emoji, label }) => {
          const count = summary.reactionCounts[key] ?? 0
          const active = summary.viewerReaction === key
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              aria-label={count > 0 ? `${label}, ${count}` : label}
              onClick={() => handleReaction(key)}
              className={cn(
                "focus-visible:ring-ring inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-md border px-2 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none",
                active
                  ? "border-primary/50 bg-primary/10 text-foreground font-medium"
                  : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <span aria-hidden="true">{emoji}</span>
              {count > 0 ? <span className="tabular-nums">{count}</span> : null}
            </button>
          )
        })}

        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={handleToggleComments}
          className="focus-visible:ring-ring border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">{commentLabel}</span>
        </button>
      </div>

      {reactionError ? (
        <p role="alert" className="text-destructive text-xs">
          {reactionError}
        </p>
      ) : null}

      {open ? (
        <div id={panelId} className="border-border/70 bg-muted/30 space-y-3 rounded-md border p-3">
          {loading ? (
            <p className="text-muted-foreground text-sm">Loading comments…</p>
          ) : null}

          {threadError ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-destructive">{threadError}</span>
              {!loaded ? (
                <Button type="button" variant="outline" size="sm" className="h-11 px-4" disabled={loading} onClick={loadInitialComments}>
                  Retry
                </Button>
              ) : null}
            </div>
          ) : null}

          {loaded && comments.length === 0 ? (
            <p className="text-muted-foreground text-sm">No comments yet.</p>
          ) : null}

          {comments.length > 0 ? (
            <ul aria-label="Comments" className="divide-border/60 divide-y">
              {comments.map((comment) => (
                <li key={comment.id} className="space-y-1 py-2 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-sm font-medium break-words">
                        {comment.isMine ? "You" : comment.authorName}
                      </span>
                      <time
                        dateTime={comment.createdAt}
                        className="text-muted-foreground ml-2 text-xs tabular-nums"
                      >
                        {formatEventTime(comment.createdAt, timeZone)}
                      </time>
                    </div>
                    {comment.canDelete ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label="Delete comment"
                        disabled={deletingId !== null}
                        onClick={() => handleDelete(comment.id)}
                        className="text-muted-foreground hover:text-destructive min-h-11 min-w-11 shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                  <p className="text-sm break-words whitespace-pre-wrap">{comment.body}</p>
                </li>
              ))}
            </ul>
          ) : null}

          {hasMore ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-11 w-full"
              disabled={loadingMore}
              onClick={handleLoadMore}
            >
              {loadingMore ? "Loading…" : "Load earlier comments"}
            </Button>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-2">
            <label htmlFor={`${panelId}-input`} className="sr-only">
              Write a comment
            </label>
            <Textarea
              id={`${panelId}-input`}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value)
                if (submitError) setSubmitError(null)
              }}
              placeholder="Write a short note…"
              rows={2}
              disabled={submitting}
              aria-invalid={Boolean(submitError)}
            />
            {submitError ? (
              <p role="alert" className="text-destructive text-xs">
                {submitError}
              </p>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <span
                className={cn(
                  "text-xs tabular-nums",
                  charCount > COMMENT_MAX_LENGTH ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {charCount >= 400 ? `${charCount}/${COMMENT_MAX_LENGTH}` : ""}
              </span>
              <Button
                type="submit"
                size="sm"
                className="min-h-11 px-4"
                disabled={submitting || charCount === 0}
              >
                {submitting ? "Posting…" : "Post"}
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  )
}
