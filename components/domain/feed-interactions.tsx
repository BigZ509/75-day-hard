"use client"

import { CircleAlert, MessageCircle, SmilePlus, Trash2 } from "lucide-react"
import { useContext, useEffect, useId, useRef, useState } from "react"

import { Avatar } from "@/components/domain/avatar"
import { PhotoViewerContext } from "@/components/domain/photo-viewer-context"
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
  usedReactions,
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
  /** What the buttons are about, for screen readers: several cards on screen have the same buttons */
  about: string
  initialSummary: FeedInteractionSummary
  timeZone: string
  /** Puts the short form of the reactions on this photo (T-110) instead of all four in a row */
  photo?: React.ReactNode
  /** What the comment button does instead of opening the comments right here */
  onComment?: () => void
  /** Start with the comments open */
  startOpen?: boolean
  /** Space around the comments and errors when the photo above them reaches the screen's edges */
  panelClassName?: string
}

function reactionStateKey(summary: FeedInteractionSummary): string {
  const counts = Object.entries(summary.reactionCounts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${v}`)
    .join(",")
  return `${summary.eventId}|${summary.commentCount}|${summary.viewerReaction ?? ""}|${counts}`
}

export function FeedInteractions({ eventId, about, initialSummary, timeZone, photo, onComment, startOpen = false, panelClassName }: FeedInteractionsProps) {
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

  // The viewer and the feed can show the same photo: each tells the other what it knows.
  const viewer = useContext(PhotoViewerContext)
  useEffect(() => viewer?.remember(summary), [viewer, summary])

  const [picking, setPicking] = useState(false)
  const pickerButton = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(startOpen)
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

  const startOpenRef = useRef(startOpen)
  useEffect(() => {
    if (!startOpenRef.current) return
    startOpenRef.current = false
    void loadInitialComments()
  })

  async function handleToggleComments() {
    if (onComment) return onComment()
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

  const reactionButtons = FEED_REACTIONS.map(({ key, emoji, label }) => {
    const count = summary.reactionCounts[key] ?? 0
    const active = summary.viewerReaction === key
    return (
      <button
        key={key}
        type="button"
        aria-pressed={active}
        aria-label={count > 0 ? `${label}, ${count}` : label}
        onClick={() => {
          void handleReaction(key)
          if (!photo) return
          setPicking(false)
          pickerButton.current?.focus()
        }}
        className={cn(
          "focus-visible:ring-ring inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-full px-2.5 focus-visible:ring-3 focus-visible:outline-none",
          active ? "bg-primary text-primary-foreground font-semibold" : "bg-secondary text-secondary-foreground hover:bg-accent",
        )}
      >
        <span aria-hidden="true">{emoji}</span>
        {count > 0 ? <span className="text-sm tabular-nums">{count}</span> : null}
      </button>
    )
  })
  const used = usedReactions(summary)

  return (
    <div role="group" aria-label={`Reactions: ${about}`} className="space-y-2">
      {photo ? (
        <div
          data-picking={picking || undefined}
          onKeyDown={(e) => {
            if (!picking || e.key !== "Escape") return
            setPicking(false)
            pickerButton.current?.focus()
          }}
          className="@container relative"
        >
          {photo}
          <div className="pointer-events-none absolute inset-x-1.5 bottom-1.5 flex items-end justify-between gap-1 *:pointer-events-auto">
            <button
              ref={pickerButton}
              type="button"
              aria-expanded={picking}
              aria-controls={`${panelId}-picker`}
              aria-label={used.length > 0 ? `React. ${used.map((r) => `${r.label} ${r.count}${r.mine ? ", yours" : ""}`).join("; ")}` : "React"}
              onClick={() => setPicking(!picking)}
              className={PHOTO_BUTTON}
            >
              {used.length === 0 ? <SmilePlus className="size-5" aria-hidden="true" /> : null}
              {used.map((r) => (
                <span key={r.key} aria-hidden="true" className={cn("inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5", r.mine && "bg-white text-black")}>
                  {r.emoji}
                  <span className="text-[13px]">{r.count}</span>
                </span>
              ))}
            </button>
            <button
              type="button"
              aria-expanded={onComment ? undefined : open}
              aria-controls={onComment ? undefined : panelId}
              aria-label={commentLabel}
              onClick={handleToggleComments}
              className={PHOTO_BUTTON}
            >
              <MessageCircle className="size-5" aria-hidden="true" />
              {summary.commentCount > 0 ? <span className="text-[13px]">{summary.commentCount}</span> : null}
            </button>
          </div>
          <div
            id={`${panelId}-picker`}
            hidden={!picking}
            className="bg-background absolute bottom-13.5 left-1.5 rounded-3xl p-1.5"
          >
            <div className="grid grid-cols-2 gap-1 @min-[13rem]:grid-cols-4">{reactionButtons}</div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1">
          {reactionButtons}
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={handleToggleComments}
            className="focus-visible:ring-ring text-muted-foreground hover:bg-accent hover:text-foreground inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm font-semibold focus-visible:ring-3 focus-visible:outline-none"
          >
            <MessageCircle className="size-5 shrink-0" aria-hidden="true" />
            {/* The four reactions leave no room for the word on the smallest phones. */}
            <span className="tabular-nums max-[350px]:sr-only">{commentLabel}</span>
            {summary.commentCount > 0 ? (
              <span aria-hidden="true" className="tabular-nums min-[351px]:hidden">
                {summary.commentCount}
              </span>
            ) : null}
          </button>
        </div>
      )}

      {reactionError ? <FieldError className={panelClassName}>{reactionError}</FieldError> : null}

      {open ? (
        <div id={panelId} className={cn("space-y-3 pt-1", panelClassName)}>
          {loading ? (
            <p className="text-muted-foreground text-sm">Loading comments…</p>
          ) : null}

          {threadError ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="flex gap-2">
                <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                {threadError}
              </span>
              {!loaded ? (
                <Button type="button" variant="outline" size="sm" disabled={loading} onClick={loadInitialComments}>
                  Retry
                </Button>
              ) : null}
            </div>
          ) : null}

          {loaded && comments.length === 0 ? (
            <p className="text-muted-foreground text-sm">No comments yet.</p>
          ) : null}

          {comments.length > 0 ? (
            <ul aria-label="Comments" className="divide-y">
              {comments.map((comment) => (
                <li key={comment.id} className="flex items-start gap-2 py-2 first:pt-0 last:pb-0">
                  <Avatar size="small" name={comment.authorName} avatar={comment.authorAvatar} />
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold wrap-anywhere">
                      {comment.isMine ? "You" : comment.authorName}
                    </span>
                    <time
                      dateTime={comment.createdAt}
                      className="text-muted-foreground ml-2 text-sm tabular-nums"
                    >
                      {formatEventTime(comment.createdAt, timeZone)}
                    </time>
                    <p className="wrap-anywhere whitespace-pre-wrap">{comment.body}</p>
                  </div>
                  {comment.canDelete ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label="Delete comment"
                      disabled={deletingId !== null}
                      onClick={() => handleDelete(comment.id)}
                      className="text-muted-foreground hover:text-foreground w-11 shrink-0 px-0"
                    >
                      <Trash2 className="size-4.5" aria-hidden="true" />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}

          {hasMore ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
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
              <FieldError>{submitError}</FieldError>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <span
                className={cn("text-sm tabular-nums", charCount > COMMENT_MAX_LENGTH ? "font-semibold" : "text-muted-foreground")}
              >
                {charCount >= 400 ? `${charCount}/${COMMENT_MAX_LENGTH}` : ""}
              </span>
              <Button
                type="submit"
                size="sm"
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

/** A round control on a photo: white on the same dark tone as `scrim`, readable on any picture. */
const PHOTO_BUTTON =
  "scrim before:hidden focus-visible:ring-ring inline-flex min-h-11 min-w-11 cursor-pointer flex-wrap items-center justify-center gap-x-0.5 rounded-full px-1.5 font-semibold tabular-nums focus-visible:ring-3 focus-visible:outline-none"

function FieldError({ className, children }: { className?: string; children: string }) {
  return (
    <p role="alert" className={cn("flex gap-2 text-sm", className)}>
      <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
      {children}
    </p>
  )
}
