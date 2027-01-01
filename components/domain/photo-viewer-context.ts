"use client"

import { createContext } from "react"

import type { FeedInteractionSummary } from "@/features/feed/interactions"
import type { TaskPhoto } from "@/lib/feed/photos"

export interface PhotoViewerApi {
  /** Opens the photo large. `from` gets the focus back; `comments` starts with the comments open. */
  open: (photo: TaskPhoto, options: { from: HTMLElement; comments?: boolean }) => void
  /** The reactions and comment count a control on this page shows now, so the viewer starts with the same. */
  remember: (summary: FeedInteractionSummary) => void
}

/** Null outside <PhotoViewer>. */
export const PhotoViewerContext = createContext<PhotoViewerApi | null>(null)
