import Link from "next/link"
import { redirect } from "next/navigation"

import { RoadmapDetailsForm } from "@/components/domain/roadmap-forms"
import { RoadmapImportForm } from "@/components/domain/roadmap-import-form"
import { ThemeToggle } from "@/components/domain/theme-toggle"
import { createRoadmap } from "@/features/roadmaps/actions"
import { listRoadmaps, roadmapToday } from "@/features/roadmaps/queries"
import { formatShortDate } from "@/lib/adapters/trophy"
import { DEFAULT_TIME_ZONE } from "@/lib/challenge/timezones"
import { createClient } from "@/lib/supabase/server"

type Summary = Awaited<ReturnType<typeof listRoadmaps>>[number]

/** Personal roadmaps (T-104): any signed-in user, with or without a squad or challenge. Private and non-scoring. */
export default async function RoadmapsPage() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect("/sign-in?next=/roadmaps")
  const roadmaps = await listRoadmaps(supabase)
  const active = roadmaps.filter((r) => !r.archived)
  const archived = roadmaps.filter((r) => r.archived)
  const today = roadmapToday(DEFAULT_TIME_ZONE)

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Roadmaps</h1>
        <ThemeToggle />
      </header>
      <p className="text-muted-foreground text-sm">Private plans with weekly milestones. Only you can see them, and they earn no XP.</p>

      {active.length === 0 ? <p className="rounded-lg border border-dashed p-4 text-sm">No roadmaps yet. Create one or import a plan below.</p> : <RoadmapList roadmaps={active} />}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Add a roadmap</h2>
        <details className="rounded-lg border px-4">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">Create from scratch</summary>
          <div className="pb-4">
            <RoadmapDetailsForm action={createRoadmap} label="Create roadmap" values={{ start_date: today }} />
          </div>
        </details>
        <details className="rounded-lg border px-4">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">Import a JSON plan</summary>
          <div className="pb-4">
            <RoadmapImportForm defaultStart={today} />
          </div>
        </details>
      </section>

      {archived.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Archived</h2>
          <RoadmapList roadmaps={archived} />
        </section>
      ) : null}
    </div>
  )
}

function RoadmapList({ roadmaps }: { roadmaps: Summary[] }) {
  return (
    <ul className="space-y-3">
      {roadmaps.map((r) => (
        <li key={r.id}>
          <Link href={`/roadmaps/${r.id}`} className="hover:bg-muted/50 focus-visible:ring-ring/50 block rounded-lg border p-4 focus-visible:ring-[3px] focus-visible:outline-none">
            <span className="flex items-start justify-between gap-3">
              <span className="font-medium wrap-anywhere">{r.name}</span>
              <span className="shrink-0 font-semibold tabular-nums">{r.progress.percent}%</span>
            </span>
            <span className="text-muted-foreground block text-sm">
              {formatShortDate(r.start_date)} – {formatShortDate(r.end_date)}
              {r.show_on_today ? " · On Today" : ""}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
