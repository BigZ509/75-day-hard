import * as React from "react"

import { cn } from "@/lib/utils"

/** One part of a settings or form screen, straight on the page: a heading, at most one line under it, the content. */
export function ScreenSection({ title, description, className, children }: { title: React.ReactNode; description?: React.ReactNode; className?: string; children?: React.ReactNode }) {
  const id = React.useId()
  return (
    <section aria-labelledby={id} className={cn("space-y-3", className)}>
      <div className="space-y-1">
        <h2 id={id} className="text-xl leading-snug font-bold tracking-tight wrap-anywhere">
          {title}
        </h2>
        {description ? <p className="text-muted-foreground text-sm">{description}</p> : null}
      </div>
      {children}
    </section>
  )
}
