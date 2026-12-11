import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { MockNotice } from "@/components/domain/mock-notice"
import { ThemeToggle } from "@/components/domain/theme-toggle"
import { TrophyPlayground } from "@/components/domain/trophy-playground"
import { MOCK_NOTICE } from "@/lib/mock/today"

export default function PlaygroundPage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-4 py-4">
      <header className="flex items-center justify-between gap-2">
        <Link
          href="/today"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Today
        </Link>
        <ThemeToggle />
      </header>
      <h1 className="text-xl font-semibold tracking-tight">Component playground</h1>
      <MockNotice>{MOCK_NOTICE}. Real Trophy UI components (commit bf4d489) with LOCKED75 fixtures.</MockNotice>
      <TrophyPlayground />
    </main>
  )
}
