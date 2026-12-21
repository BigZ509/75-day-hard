import Link from "next/link"
import { notFound, redirect } from "next/navigation"

import { ProgressBar } from "@/components/domain/progress-bar"
import { ConfirmAction, RoadmapDetailsForm, RoadmapForm } from "@/components/domain/roadmap-forms"
import { RoadmapMoveToToday, RoadmapTaskCheck } from "@/components/domain/roadmap-task-check"
import { AddMilestone, AddRoadmapTask, MilestoneEditor, RoadmapTaskEditor } from "@/components/domain/roadmap-task-editor"
import { deleteRoadmap, setRoadmapArchived, setTodayRoadmap, updateRoadmap } from "@/features/roadmaps/actions"
import { getRoadmap, roadmapToday, type RoadmapMilestone, type RoadmapTask } from "@/features/roadmaps/queries"
import { formatShortDate } from "@/lib/adapters/trophy"
import { TIME_ZONES } from "@/lib/challenge/timezones"
import { isHttpLink } from "@/lib/roadmaps/import"
import { roadmapProgress } from "@/lib/roadmaps/progress"
import { isRestDay, overdueTasks, phase, tasksDueOn, upcomingTasks } from "@/lib/roadmaps/schedule"
import { currentWeek, weekCount } from "@/lib/roadmaps/weeks"
import { createClient } from "@/lib/supabase/server"

const milestoneLabel = (m: RoadmapMilestone) => (m.week === null ? m.title : `Week ${m.week} · ${m.title}`)

function taskMeta(task: RoadmapTask) {
  const parts = [task.due_date ? `Due ${formatShortDate(task.due_date)}` : null, task.estimated_minutes ? `${task.estimated_minutes} min` : null, task.optional ? "Optional" : null]
  return parts.filter(Boolean).join(" · ") || undefined
}

/** One roadmap: what's due, its milestones and tasks, and its settings. Signed-in owner only (RLS hides the rest). */
export default async function RoadmapPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect(`/sign-in?next=${encodeURIComponent(`/roadmaps/${id}`)}`)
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
    <div className="space-y-6">
      <header className="space-y-2">
        <Link href="/roadmaps" className="text-primary inline-flex min-h-11 items-center text-sm font-medium">
          ← Roadmaps
        </Link>
        <h1 className="text-xl font-semibold tracking-tight wrap-anywhere">{roadmap.name}</h1>
        {roadmap.description ? <p className="text-sm whitespace-pre-line wrap-anywhere">{roadmap.description}</p> : null}
        <p className="text-muted-foreground text-sm">
          {formatShortDate(start)} – {formatShortDate(end)} · {TIME_ZONES.find((z) => z.id === roadmap.time_zone)?.label ?? roadmap.time_zone} · {status}
          {roadmap.archived ? " · Archived" : ""}
        </p>
        {locked ? <p className="bg-muted rounded-md px-3 py-2 text-sm">Archived. Unarchive to make changes.</p> : null}
        <ProgressBar value={progress.percent} label="Roadmap progress" />
        <p className="text-sm">
          {progress.done} of {progress.total} required tasks done ({progress.percent}%)
        </p>
      </header>

      {overdue.length > 0 ? (
        <TaskSection id="overdue" title="Overdue">
          {overdue.map((t) => (
            <li key={t.id} className="rounded-lg border pb-2">
              <RoadmapTaskCheck id={t.id} title={t.title} done={t.done} meta={taskMeta(t)} disabled={locked} />
              {locked ? null : <RoadmapMoveToToday id={t.id} />}
            </li>
          ))}
        </TaskSection>
      ) : null}

      <TaskSection id="today" title="Today">
        {dueToday.map((t) => (
          <li key={t.id}>
            <RoadmapTaskCheck id={t.id} title={t.title} done={t.done} meta={taskMeta(t)} disabled={locked} />
          </li>
        ))}
        {dueToday.length === 0 ? (
          <li className="text-muted-foreground text-sm">{now === "active" && isRestDay(tasks, today) ? "Rest day — nothing scheduled today." : "Nothing due today."}</li>
        ) : null}
      </TaskSection>

      {upcoming.length > 0 ? (
        <TaskSection id="upcoming" title="Upcoming">
          {upcoming.map((t) => (
            <li key={t.id}>
              <RoadmapTaskCheck id={t.id} title={t.title} done={t.done} meta={taskMeta(t)} disabled={locked} />
            </li>
          ))}
        </TaskSection>
      ) : null}

      <section aria-labelledby="milestones-heading" className="space-y-4">
        <h2 id="milestones-heading" className="text-lg font-semibold">
          Milestones
        </h2>
        {roadmap.roadmap_milestones.map((m) => {
          const p = roadmapProgress(m.roadmap_tasks)
          const open = m.roadmap_tasks.filter((t) => !t.done)
          const done = m.roadmap_tasks.filter((t) => t.done)
          return (
            <div key={m.id} className="space-y-2 rounded-lg border p-3">
              <h3 className="flex items-start justify-between gap-3 font-medium">
                <span className="wrap-anywhere">{milestoneLabel(m)}</span>
                <span className="text-muted-foreground shrink-0 text-sm tabular-nums">
                  {p.done}/{p.total}
                </span>
              </h3>
              {m.notes ? <p className="text-muted-foreground text-sm whitespace-pre-line wrap-anywhere">{m.notes}</p> : null}
              <ul className="space-y-2">{open.map((t) => <TaskItem key={t.id} task={t} locked={locked} />)}</ul>
              {done.length > 0 ? (
                <details>
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Completed ({done.length})</summary>
                  <ul className="space-y-2">{done.map((t) => <TaskItem key={t.id} task={t} locked={locked} />)}</ul>
                </details>
              ) : null}
              {locked ? null : <MilestoneEditor milestone={{ id: m.id, title: m.title, week: m.week, notes: m.notes }} maxWeek={weekCount(start, end)} />}
            </div>
          )
        })}
        {locked ? null : (
          <Collapsible title="Add a milestone">
            <AddMilestone roadmapId={roadmap.id} maxWeek={weekCount(start, end)} />
          </Collapsible>
        )}
        {!locked && roadmap.roadmap_milestones.length > 0 ? (
          <Collapsible title="Add a task">
            <AddRoadmapTask milestones={roadmap.roadmap_milestones.map((m) => ({ id: m.id, label: milestoneLabel(m) }))} />
          </Collapsible>
        ) : null}
      </section>

      <section aria-labelledby="settings-heading" className="space-y-3">
        <h2 id="settings-heading" className="text-lg font-semibold">
          Settings
        </h2>
        {!locked ? (
          <RoadmapForm action={setTodayRoadmap} label={roadmap.show_on_today ? "Remove from Today" : "Show on Today"} variant="outline">
            <input type="hidden" name="id" value={roadmap.id} />
            <input type="hidden" name="show" value={String(!roadmap.show_on_today)} />
          </RoadmapForm>
        ) : null}
        <RoadmapForm action={setRoadmapArchived} label={roadmap.archived ? "Unarchive" : "Archive"} variant="outline">
          <input type="hidden" name="id" value={roadmap.id} />
          <input type="hidden" name="archived" value={String(!roadmap.archived)} />
        </RoadmapForm>
        {locked ? null : (
          <Collapsible title="Edit details">
            <RoadmapDetailsForm action={updateRoadmap} label="Save details" values={{ id: roadmap.id, name: roadmap.name, description: roadmap.description, start_date: start, end_date: end, time_zone: roadmap.time_zone }} />
          </Collapsible>
        )}
        <ConfirmAction action={deleteRoadmap} id={roadmap.id} label="Delete roadmap" confirmLabel="Delete this roadmap with all its milestones and tasks? This can't be undone." />
      </section>
    </div>
  )
}

function TaskSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="space-y-2">
      <h2 id={`${id}-heading`} className="text-lg font-semibold">
        {title}
      </h2>
      <ul className="space-y-2">{children}</ul>
    </section>
  )
}

function Collapsible({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="rounded-lg border px-3">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium">{title}</summary>
      <div className="pb-3">{children}</div>
    </details>
  )
}

function TaskItem({ task, locked }: { task: RoadmapTask; locked: boolean }) {
  const links = task.links.filter(isHttpLink) // the database only stores web links; checked again before rendering an href
  return (
    <li className="rounded-lg border py-1">
      <RoadmapTaskCheck id={task.id} title={task.title} done={task.done} meta={taskMeta(task)} disabled={locked} />
      {task.criteria ? (
        <p className="px-2 text-sm wrap-anywhere">
          <span className="font-medium">Done when:</span> {task.criteria}
        </p>
      ) : null}
      {links.map((link, i) => (
        <a key={i} href={link} target="_blank" rel="noopener noreferrer" className="text-primary flex min-h-11 items-center px-2 text-sm underline wrap-anywhere">
          {link}
        </a>
      ))}
      {task.notes ? <p className="text-muted-foreground px-2 text-sm whitespace-pre-line wrap-anywhere">{task.notes}</p> : null}
      {locked ? null : <RoadmapTaskEditor task={task} />}
    </li>
  )
}
