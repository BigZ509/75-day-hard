import type * as React from "react"

import { cn } from "@/lib/utils"

/** A screen that is still loading: its real title, then quiet shapes where the content will be, so nothing jumps. */
export function LoadingScreen({ label, title, children }: { label: string; title: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-7" aria-busy="true">
      {title}
      <span role="status" className="sr-only">
        {label}
      </span>
      <div aria-hidden="true" className="space-y-7">
        {children}
      </div>
    </div>
  )
}

export function LoadingBlock({ className }: { className?: string }) {
  return <div className={cn("bg-muted rounded-md motion-safe:animate-pulse", className)} />
}

/** Rows of 56px with a hairline between them, like the lists they stand for. */
export function LoadingRows({ count, className }: { count: number; className?: string }) {
  return (
    <div className="divide-y">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={cn("flex h-14 items-center", className)}>
          <LoadingBlock className="h-4 w-2/3" />
        </div>
      ))}
    </div>
  )
}

/** Labelled form fields. */
export function LoadingFields({ count, fieldClassName }: { count: number; fieldClassName?: string }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className="space-y-2">
      <LoadingBlock className="h-4 w-28" />
      <LoadingBlock className={cn("h-12 rounded-xl", fieldClassName)} />
    </div>
  ))
}
