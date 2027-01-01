"use client"

import { useContext, useRef } from "react"

import { FeedInteractions } from "@/components/domain/feed-interactions"
import { PhotoButton } from "@/components/domain/photo-viewer"
import { PhotoViewerContext } from "@/components/domain/photo-viewer-context"
import { ProofImage } from "@/components/domain/proof-image"
import { emptyInteractionSummary, type FeedInteractionSummary } from "@/features/feed/interactions"
import { photoTitle, type TaskPhoto } from "@/lib/feed/photos"
import { photoUrl } from "@/lib/proof/url"

interface FeedPhotoProps {
  photo: TaskPhoto
  summary?: FeedInteractionSummary
  timeZone: string
  /** The task's name on the picture, when a card has more than one */
  label?: string
  /** The picture's shape */
  shape: string
}

/** A shared photo in a feed card: the picture opens the viewer, its reactions sit on it, and comments open in the viewer. */
export function FeedPhoto({ photo, summary, timeZone, label, shape }: FeedPhotoProps) {
  const viewer = useContext(PhotoViewerContext)
  const button = useRef<HTMLButtonElement>(null)
  const title = photoTitle(photo)
  const eventId = photo.eventId ?? ""
  return (
    <FeedInteractions
      eventId={eventId}
      about={title}
      initialSummary={summary ?? emptyInteractionSummary(eventId)}
      timeZone={timeZone}
      onComment={() => button.current && viewer?.open(photo, { from: button.current, comments: true })}
      photo={
        <PhotoButton ref={button} photo={photo} className="relative">
          <ProofImage src={photoUrl(photo.id, "medium")} alt={`${title} photo`} className={`${shape} w-full`} />
          {label ? (
            <span aria-hidden="true" className="scrim absolute top-1.5 left-1.5 rounded-full px-2.5 py-1 text-[13px] leading-none font-semibold before:hidden">
              {label}
            </span>
          ) : null}
        </PhotoButton>
      }
    />
  )
}
