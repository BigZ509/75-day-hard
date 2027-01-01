"use client"

import { X } from "lucide-react"
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"

import { Avatar } from "@/components/domain/avatar"
import { FeedInteractions } from "@/components/domain/feed-interactions"
import { PhotoAudience } from "@/components/domain/photo-audience"
import { PhotoViewerContext, type PhotoViewerApi } from "@/components/domain/photo-viewer-context"
import { ProofImage } from "@/components/domain/proof-image"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer"
import type { MemberAvatar } from "@/features/avatars/queries"
import { emptyInteractionSummary, type FeedInteractionSummary } from "@/features/feed/interactions"
import { formatEventTime } from "@/lib/feed/format"
import { photoTitle, type TaskPhoto } from "@/lib/feed/photos"
import { photoUrl } from "@/lib/proof/url"
import { useBackgroundRefresh } from "@/lib/use-background-refresh"
import { cn } from "@/lib/utils"

interface PhotoViewerProps {
  /** Reactions and comment counts by event id */
  summaries: ReadonlyMap<string, FeedInteractionSummary>
  /** From getSquadAvatars, by user id */
  avatars: ReadonlyMap<string, MemberAvatar>
  squadName: string
  timeZone: string
  /** Gets the focus when the opened photo has left the page, because its author stopped sharing it */
  fallbackFocusId: string
  children: React.ReactNode
}

/**
 * One large-photo sheet for a whole page (T-110); anything inside opens it with <PhotoButton>. It keeps its own copy of
 * the photo: changing who sees it refreshes the page at once, and the viewer must survive its picture leaving the grid.
 */
export function PhotoViewer({ summaries, avatars, squadName, timeZone, fallbackFocusId, children }: PhotoViewerProps) {
  const refresh = useBackgroundRefresh()
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState<{ photo: TaskPhoto; comments: boolean; summary?: FeedInteractionSummary; from: typeof summaries } | null>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const known = useRef(new Map<string, FeedInteractionSummary>())
  const loaded = useRef(summaries)

  useEffect(() => {
    if (loaded.current === summaries) return
    loaded.current = summaries
    known.current.clear() // the page was read again, which is newer
  }, [summaries])

  // Focus can reach this dialog before Radix transfers its document listener from the day sheet.
  // Capture first, and use the same close path as a tap so Vaul restores scrolling and focus.
  useLayoutEffect(() => {
    if (!open) return
    function onEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
      const button = closeButton.current
      if (!(event.target instanceof Element) || !button?.closest('[role="dialog"]')?.contains(event.target)) return
      event.preventDefault()
      // Let the reaction picker's own key handler close just the choices.
      if (!event.target.closest("[data-picking]")) button.click()
    }
    window.addEventListener("keydown", onEscape, true)
    return () => window.removeEventListener("keydown", onEscape, true)
  }, [open])

  const api = useMemo<PhotoViewerApi>(
    () => ({
      open: (photo, { from, comments = false }) => {
        trigger.current = from
        const id = photo.eventId ?? ""
        setShown({ photo, comments, summary: known.current.get(id) ?? loaded.current.get(id), from: loaded.current })
        setOpen(true)
      },
      remember: (summary) => void known.current.set(summary.eventId, summary),
    }),
    []
  )

  const photo = shown?.photo
  const eventId = photo?.eventId
  const summary = shown && eventId ? ((shown.from === summaries ? undefined : summaries.get(eventId)) ?? shown.summary ?? emptyInteractionSummary(eventId)) : undefined
  const title = photo ? photoTitle(photo) : ""
  const picture = photo ? <ProofImage key={photo.id} src={photoUrl(photo.id, "medium")} alt={`${title} photo`} lazy={false} className="h-[min(62dvh,133vw,37rem)] w-full object-contain" /> : null

  return (
    <PhotoViewerContext value={api}>
      {children}
      <Drawer
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) refresh() // so the page shows reactions and comments given here
        }}
      >
        {photo ? (
          <DrawerContent
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              const target = trigger.current?.isConnected ? trigger.current : document.getElementById(fallbackFocusId)
              target?.focus({ preventScroll: true })
            }}
          >
            <div className="space-y-4 overflow-y-auto px-4 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
              <div className="flex items-start gap-3">
                <Avatar name={photo.name} avatar={avatars.get(photo.userId)?.avatar} className="mt-1" />
                <div className="min-w-0 flex-1">
                  <DrawerTitle className="wrap-anywhere">{title}</DrawerTitle>
                  <DrawerDescription>
                    Day {photo.day} · {formatEventTime(photo.createdAt, timeZone)}
                  </DrawerDescription>
                </div>
                <DrawerClose asChild>
                  <Button ref={closeButton} type="button" variant="secondary" size="icon" aria-label="Close photo">
                    <X aria-hidden="true" />
                  </Button>
                </DrawerClose>
              </div>
              <div className="bleed">
                {summary ? (
                  <FeedInteractions key={photo.id} eventId={summary.eventId} about={title} initialSummary={summary} timeZone={timeZone} photo={picture} startOpen={shown.comments} panelClassName="mx-4" />
                ) : (
                  picture
                )}
              </div>
              {photo.mine ? (
                <PhotoAudience
                  key={photo.id}
                  taskId={photo.mine.taskId}
                  shared={photo.mine.shared}
                  squadName={squadName}
                  // A slow save may answer after another photo was opened: it is about this photo only.
                  onSaved={(shared) => setShown((now) => (now?.photo.mine && now.photo.id === photo.id ? { ...now, photo: { ...now.photo, mine: { ...now.photo.mine, shared } } } : now))}
                />
              ) : null}
              <Button asChild variant="secondary" className="w-full">
                <a href={photoUrl(photo.id)} target="_blank" rel="noopener noreferrer">
                  View full size
                </a>
              </Button>
            </div>
          </DrawerContent>
        ) : null}
      </Drawer>
    </PhotoViewerContext>
  )
}

/** Wraps a picture of a photo and opens it in the page's viewer. */
export function PhotoButton({ photo, className, ...props }: { photo: TaskPhoto } & Omit<React.ComponentProps<"button">, "onClick" | "type">) {
  const viewer = useContext(PhotoViewerContext)
  return (
    <button
      type="button"
      onClick={(event) => viewer?.open(photo, { from: event.currentTarget })}
      className={cn("focus-visible:ring-ring block w-full cursor-pointer focus-visible:z-1 focus-visible:ring-3 focus-visible:outline-none focus-visible:ring-inset", className)}
      {...props}
    />
  )
}
