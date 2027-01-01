import type { LucideIcon } from "lucide-react"
import { notFound } from "next/navigation"

import { DisclosureSummary } from "@/components/domain/disclosure-summary"
import { AddIcon, EditIcon, OverdueIcon } from "@/components/domain/icons"
import { ProgressBar } from "@/components/domain/progress-bar"
import { ConfirmAction, RoadmapDetailsForm, RoadmapForm } from "@/components/domain/roadmap-forms"
import { RoadmapMoveToToday, RoadmapTaskCheck } from "@/components/domain/roadmap-task-check"
import { AddMilestone, AddRoadmapTask, MilestoneEditor, RoadmapTaskEditor } from "@/components/domain/roadmap-task-editor"
import { SubpageHeader } from "@/components/domain/subpage-header"
import { requireChallengeSession } from "@/features/challenge/require"
import { deleteRoadmap, setRoadmapArchived, setTodayRoadmap, updateRoadmap } from "@/features/roadmaps/actions"
import { getRoadmap, roadmapToday, type RoadmapMilestone, type RoadmapTask } from "@/features/roadmaps/queries"
import { formatShortDate } from "@/lib/adapters/trophy"
import { TIME_ZONES } from "@/lib/challenge/timezones"
import { isHttpLink } from "@/lib/roadmaps/import"
import { roadmapProgress } from "@/lib/roadmaps/progress"
import { isRestDay, overdueTasks, phase, tasksDueOn, upcomingTasks } from "@/lib/roadmaps/schedule"
import { currentWeek, weekCount } from "@/lib/roadmaps/weeks"
import { cn } from "@/lib/utils"

const milestoneLabel = (m: RoadmapMilestone) => (m.week === null ? m.title : `Week ${m.week} · ${m.title}`)

function taskMeta(task: RoadmapTask) {
  const parts = [task.due_date ? `Due ${formatShortDate(task.due_date)}` : null, task.estimated_minutes ? `${task.estimated_minutes} min` : null, task.optional ? "Optional" : null]
  return parts.filter(Boolean).join(" · ") || undefined
}

/** One roadmap: what's due, its milestones and tasks, and its settings. Signed-in owner only (RLS hides the rest). */
export default async function RoadmapPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase } = await requireChallengeSession(`/roadmaps/${id}`)
  const roadmap = await getRoadmap(supabase, id)
  if (!roadmap) notFound()

  const { start_date: start, end_date: end } = roadmap
  const today = roadmapToday(roadmap.time_zone)
  const tasks = roadmap.roadmap_milestones.flatMap((m) => m.roadmap_tasks)
  const now = phase(start, end, today)
  const progress = roadmapProgress(tasks)
  const overdue = overdueTasks(tasks, today)
  const dueToday = tasksDueOn(tasks, today)
  const upcoming = upcomingTasks(tasks, today, 5)
  const locked = roadmap.archived // read-only until unarchived; the database refuses changes anyway (review R1)
  const status = { before: `Starts ${formatShortDate(start)}`, active: `Week ${currentWeek(start, end, today)} of ${weekCount(start, end)}`, finished: "Finished" }[now]

  return (
    <div className="space-y-8">
      <SubpageHeader title={roadmap.name} back="/roadmaps" backLabel="Roadmaps">
        <p className="text-muted-foreground mt-2 text-sm">
          {formatShortDate(start)} – {formatShortDate(end)} · {TIME_ZONES.find((z) => z.id === roadmap.time_zone)?.label ?? roadmap.time_zone} · {status}
          {roadmap.archived ? " · Archived" : ""}
        </p>
        {roadmap.description ? <p className="mt-3 whitespace-pre-line wrap-anywhere">{roadmap.description}</p> : null}
        {locked ? <p className="bg-card mt-4 rounded-2xl px-4 py-3 font-semibold">Archived. Unarchive to make changes.</p> : null}
        <p className="mt-5 mb-2 text-sm font-medium tabular-nums">
          {progress.done} of {progress.total} required tasks done ({progress.percent}%)
        </p>
        <ProgressBar value={progress.percent} label="Roadmap progress" />
        {!locked ? (
          <RoadmapForm action={setTodayRoadmap} label={roadmap.show_on_today ? "Remove from Today" : "Show on Today"} variant="outline" className="mt-5 space-y-3">
            <input type="hidden" name="id" value={roadmap.id} />
            <input type="hidden" name="show" value={String(!roadmap.show_on_today)} />
          </RoadmapForm>
        ) : null}
      </SubpageHeader>

      {overdue.length > 0 ? (
        <TaskSection id="overdue" title="Overdue" overdueCount={overdue.length}>
          {overdue.map((t) => (
            <li key={t.id} className="py-1">
              <RoadmapTaskCheck id={t.id} title={t.title} done={t.done} meta={taskMeta(t)} disabled={locked} />
              {locked ? null : (
                <div className={cn(BESIDE_CHECKBOX, "pb-3")}>
                  <RoadmapMoveToToday id={t.id} />
                </div>
              )}
            </li>
          ))}
        </TaskSection>
      ) : null}

      <TaskSection id="today" title="Today">
        {dueToday.map((t) => (
          <li key={t.id} className="py-1">
            <RoadmapTaskCheck id={t.id} title={t.title} done={t.done} meta={taskMeta(t)} disabled={locked} />
          </li>
        ))}
        {dueToday.length === 0 ? (
          <li className="text-muted-foreground py-4">{now === "active" && isRestDay(tasks, today) ? "Rest day. Nothing scheduled today." : "Nothing due today."}</li>
        ) : null}
      </TaskSection>

      {upcoming.length > 0 ? (
        <TaskSection id="upcoming" title="Upcoming">
          {upcoming.map((t) => (
            <li key={t.id} className="py-1">
              <RoadmapTaskCheck id={t.id} title={t.title} done={t.done} meta={taskMeta(t)} disabled={locked} />
            </li>
          ))}
        </TaskSection>
      ) : null}

      <section aria-labelledby="milestones-heading" className="space-y-5">
        <h2 id="milestones-heading" className={H2}>
          Milestones
        </h2>
        {roadmap.roadmap_milestones.map((m) => {
          const p = roadmapProgress(m.roadmap_tasks)
          const open = m.roadmap_tasks.filter((t) => !t.done)
          const done = m.roadmap_tasks.filter((t) => t.done)
          return (
            <div key={m.id}>
              <h3 className="flex items-start justify-between gap-3 font-semibold">
                <span className="min-w-0 wrap-anywhere">{milestoneLabel(m)}</span>
                <span className="text-muted-foreground shrink-0 text-sm leading-6 font-normal tabular-nums">
                  {p.done}/{p.total}
                </span>
              </h3>
              {m.notes ? <p className="text-muted-foreground mt-1 text-sm whitespace-pre-line wrap-anywhere">{m.notes}</p> : null}
              {open.length > 0 ? (
                <ul className={cn(TASK_LIST, "mt-2")}>
                  {open.map((t) => (
                    <TaskItem key={t.id} task={t} locked={locked} />
                  ))}
                </ul>
              ) : null}
              {done.length > 0 ? (
                <details>
                  <DisclosureSummary quiet>Completed ({done.length})</DisclosureSummary>
                  <ul className={TASK_LIST}>
                    {done.map((t) => (
                      <TaskItem key={t.id} task={t} locked={locked} />
                    ))}
                  </ul>
                </details>
              ) : null}
              {locked ? null : <MilestoneEditor milestone={{ id: m.id, title: m.title, week: m.week, notes: m.notes }} maxWeek={weekCount(start, end)} />}
            </div>
          )
        })}
        {locked ? null : (
          <div className="divide-y border-y">
            <Collapsible title="Add a milestone" icon={AddIcon}>
              <AddMilestone roadmapId={roadmap.id} maxWeek={weekCount(start, end)} />
            </Collapsible>
            {roadmap.roadmap_milestones.length > 0 ? (
              <Collapsible title="Add a task" icon={AddIcon}>
                <AddRoadmapTask milestones={roadmap.roadmap_milestones.map((m) => ({ id: m.id, label: milestoneLabel(m) }))} />
              </Collapsible>
            ) : null}
          </div>
        )}
      </section>

      <section aria-labelledby="settings-heading" className="space-y-4">
        <h2 id="settings-heading" className={H2}>
          Settings
        </h2>
        {locked ? null : (
          <div className="border-y">
            <Collapsible title="Edit details" icon={EditIcon}>
              <RoadmapDetailsForm action={updateRoadmap} label="Save details" values={{ id: roadmap.id, name: roadmap.name, description: roadmap.description, start_date: start, end_date: end, time_zone: roadmap.time_zone }} />
            </Collapsible>
          </div>
        )}
        <RoadmapForm action={setRoadmapArchived} label={roadmap.archived ? "Unarchive" : "Archive"} variant="secondary">
          <input type="hidden" name="id" value={roadmap.id} />
          <input type="hidden" name="archived" value={String(!roadmap.archived)} />
        </RoadmapForm>
        <ConfirmAction action={deleteRoadmap} id={roadmap.id} label="Delete roadmap" confirmLabel="Delete this roadmap with all its milestones and tasks? This can't be undone." />
      </section>
    </div>
  )
}

const H2 = "text-xl font-bold tracking-tight"
const TASK_LIST = "divide-y border-y"
/** Lines up with a task's title: its checkbox and the gap after it. */
const BESIDE_CHECKBOX = "pl-9"

/** `overdueCount` marks the section that needs attention: a raised surface, an icon and the count, never red. */
function TaskSection({ id, title, overdueCount, children }: { id: string; title: string; overdueCount?: number; children: React.ReactNode }) {
  const heading = `${id}-heading`
  if (overdueCount !== undefined) {
    return (
      <section id={id} aria-labelledby={heading} className="bg-card rounded-2xl px-4 pt-4 pb-1">
        <div className="flex items-center gap-2">
          <OverdueIcon className="size-5 shrink-0" aria-hidden="true" />
          <h2 id={heading} className={cn(H2, "flex-1")}>
            {title}
          </h2>
          <span className="font-semibold tabular-nums">{overdueCount}</span>
        </div>
        <ul className="mt-1 divide-y">{children}</ul>
      </section>
    )
  }
  return (
    <section id={id} aria-labelledby={heading} className="space-y-3">
      <h2 id={heading} className={H2}>
        {title}
      </h2>
      <ul className={TASK_LIST}>{children}</ul>
    </section>
  )
}

function Collapsible({ title, icon, children }: { title: string; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <details>
      <DisclosureSummary icon={icon}>{title}</DisclosureSummary>
      <div className="pt-2 pb-6">{children}</div>
    </details>
  )
}

function TaskItem({ task, locked }: { task: RoadmapTask; locked: boolean }) {
  const links = task.links.filter(isHttpLink) // the database only stores web links; checked again before rendering an href
  return (
    <li className="py-1">
      <RoadmapTaskCheck id={task.id} title={task.title} done={task.done} meta={taskMeta(task)} disabled={locked} />
      <div className={BESIDE_CHECKBOX}>
        {task.criteria ? (
          <p className="text-sm wrap-anywhere">
            <span className="font-semibold">Done when:</span> {task.criteria}
          </p>
        ) : null}
        {links.map((link, i) => (
          <a key={i} href={link} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-sm underline underline-offset-4 wrap-anywhere">
            {link}
          </a>
        ))}
        {task.notes ? <p className="text-muted-foreground text-sm whitespace-pre-line wrap-anywhere">{task.notes}</p> : null}
        {locked ? null : <RoadmapTaskEditor task={task} />}
      </div>
    </li>
  )
}
