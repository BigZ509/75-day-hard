import type * as React from "react"

import { cn } from "@/lib/utils"

/** The top of every tab: a big plain title, one line of facts under it, and at most one thing at the end. */
export function PageHeader({ title, after, children, end, className }: { title: React.ReactNode; after?: React.ReactNode; children?: React.ReactNode; end?: React.ReactNode; className?: string }) {
  return (
    <header className={cn("flex min-h-11 flex-wrap items-end justify-between gap-x-3 gap-y-2 pt-2", className)}>
      <div className="min-w-0 flex-1 basis-40">
        <h1 className="text-[2.375rem] leading-none font-bold tracking-[-0.035em] wrap-anywhere max-[350px]:text-[2.0625rem]">
          {title}
          {after ? <span className="text-muted-foreground ml-1 text-xl font-medium tracking-tight whitespace-nowrap"> {after}</span> : null}
        </h1>
        {children ? <div className="mt-2 leading-snug tabular-nums">{children}</div> : null}
      </div>
      {end ? <div className="shrink-0 text-right leading-snug tabular-nums">{end}</div> : null}
    </header>
  )
}
