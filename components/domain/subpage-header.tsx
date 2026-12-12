import Link from "next/link"
import { ArrowLeft } from "lucide-react"

/** Header for screens reached from Today: a 44px back link and the screen's title. */
export function SubpageHeader({ title, back = "/today", backLabel = "Today" }: { title: string; back?: string; backLabel?: string }) {
  return (
    <header className="space-y-2">
      <Link
        href={back}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {backLabel}
      </Link>
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
    </header>
  )
}
