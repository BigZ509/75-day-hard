import type * as React from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

/** Header for screens below a tab: a 44px back link, the screen's title, and what belongs right under it. */
export function SubpageHeader({ title, back = "/today", backLabel = "Today", children }: { title: string; back?: string; backLabel?: string; children?: React.ReactNode }) {
  return (
    <header>
      <Link
        href={back}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 font-medium focus-visible:ring-[3px] focus-visible:outline-none"
      >
        <ArrowLeft className="size-5" aria-hidden="true" />
        {backLabel}
      </Link>
      <h1 className="mt-1 text-3xl leading-tight font-bold tracking-[-0.03em] wrap-anywhere">{title}</h1>
      {children}
    </header>
  )
}
