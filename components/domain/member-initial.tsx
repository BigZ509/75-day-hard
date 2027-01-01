import type * as React from "react"

import { YouIcon } from "@/components/domain/icons"
import { cn } from "@/lib/utils"
import { initialOf } from "@/lib/util/initial"

/**
 * A member's initial in a circle, shown until T-111's avatars replace it. The name always stands next to it, so it is
 * hidden from screen readers, and it is drawn by CSS so it never becomes part of the row's text ("AAlex").
 */
export function MemberInitial({ name, className }: { name: string; className?: string }) {
  const circle = cn("bg-muted text-foreground flex size-16 shrink-0 items-center justify-center rounded-full text-2xl font-bold", className)
  if (!name.trim()) {
    return (
      <span aria-hidden="true" className={circle}>
        <YouIcon className="size-1/2" />
      </span>
    )
  }
  return <span aria-hidden="true" data-initial={initialOf(name)} className={cn(circle, "before:content-[attr(data-initial)]")} />
}

/** Who this is: the picture, then the name with a line under it. Long names wrap beside the picture. */
export function Identity({ picture, children, controls }: { picture: React.ReactNode; children: React.ReactNode; controls?: React.ReactNode }) {
  return (
    <>
      <div className="flex items-center gap-4">
        {picture}
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      {controls ? <div className="mt-4 flex flex-wrap gap-2 *:min-w-[10.5rem] *:flex-1">{controls}</div> : null}
    </>
  )
}
