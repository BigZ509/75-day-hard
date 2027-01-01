import Link from "next/link"
import { redirect } from "next/navigation"

import { DisclosureSummary } from "@/components/domain/disclosure-summary"
import { AddIcon, ImportIcon } from "@/components/domain/icons"
import { PageHeader } from "@/components/domain/page-header"
import { ProgressBar } from "@/components/domain/progress-bar"
import { RoadmapDetailsForm } from "@/components/domain/roadmap-forms"
import { RoadmapImportForm } from "@/components/domain/roadmap-import-form"
import { ScreenSection } from "@/components/domain/screen-section"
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
    <div className="space-y-8">
      <PageHeader title="Roadmaps">Private plans with weekly milestones. Only you can see them, and they earn no XP.</PageHeader>

      {active.length === 0 ? <p className="text-muted-foreground">No roadmaps yet. Create one or import a plan below.</p> : <RoadmapList roadmaps={active} />}

      <ScreenSection title="Add a roadmap">
        <div className="divide-y border-y">
          <details>
            <DisclosureSummary icon={AddIcon}>Create from scratch</DisclosureSummary>
            <div className="pt-2 pb-6">
              <RoadmapDetailsForm action={createRoadmap} label="Create roadmap" values={{ start_date: today }} />
            </div>
          </details>
          <details>
            <DisclosureSummary icon={ImportIcon}>Import a JSON plan</DisclosureSummary>
            <div className="pt-2 pb-6">
              <RoadmapImportForm defaultStart={today} />
            </div>
          </details>
        </div>
      </ScreenSection>

      {archived.length > 0 ? (
        <ScreenSection title="Archived">
          <RoadmapList roadmaps={archived} />
        </ScreenSection>
      ) : null}
    </div>
  )
}

function RoadmapList({ roadmaps }: { roadmaps: Summary[] }) {
  return (
    <ul className="divide-y border-y">
      {roadmaps.map((r) => (
        <li key={r.id}>
          <Link href={`/roadmaps/${r.id}`} className="active:bg-accent focus-visible:ring-ring -mx-2 block rounded-lg px-2 py-4 focus-visible:ring-[3px] focus-visible:outline-none">
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0 font-semibold wrap-anywhere">{r.name}</span>
              <span className="shrink-0 font-semibold tabular-nums">{r.progress.percent}%</span>
            </span>
            <span className="text-muted-foreground block text-sm">
              {formatShortDate(r.start_date)} – {formatShortDate(r.end_date)}
              {r.show_on_today ? " · On Today" : ""}
            </span>
            <ProgressBar value={r.progress.percent} label={`${r.name} progress`} className="mt-3" />
          </Link>
        </li>
      ))}
    </ul>
  )
}
