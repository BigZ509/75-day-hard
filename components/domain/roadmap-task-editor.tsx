"use client"

import { Check } from "lucide-react"

import { DisclosureSummary } from "@/components/domain/disclosure-summary"
import { NativeSelect } from "@/components/domain/native-select"
import { ConfirmAction, Field, RoadmapForm } from "@/components/domain/roadmap-forms"
import { Label } from "@/components/ui/label"
import { addMilestone, addRoadmapTask, deleteMilestone, deleteRoadmapTask, updateMilestone, updateRoadmapTask } from "@/features/roadmaps/actions"
import type { RoadmapMilestone, RoadmapTask } from "@/features/roadmaps/queries"
import { ROADMAP_LIMITS as L } from "@/lib/roadmaps/import"

/** Edit one task (due date = reschedule), or delete it. Collapsed until opened. */
export function RoadmapTaskEditor({ task }: { task: RoadmapTask }) {
  return (
    <details>
      <DisclosureSummary quiet>Edit task</DisclosureSummary>
      <div className="space-y-3 pt-1 pb-4">
        <RoadmapForm action={updateRoadmapTask} label="Save task">
          <input type="hidden" name="id" value={task.id} />
          <Field label="Title" name="title" required maxLength={L.taskTitleMax} defaultValue={task.title} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Due date" name="due_date" type="date" defaultValue={task.due_date ?? ""} />
            <Field label="Minutes" name="estimated_minutes" type="number" inputMode="numeric" min={L.estimatedMinutesMin} max={L.estimatedMinutesMax} defaultValue={task.estimated_minutes ?? ""} />
          </div>
          <Field label="Done when (optional)" name="criteria" as="textarea" maxLength={L.criteriaMax} defaultValue={task.criteria ?? ""} />
          <Field label="Links, one per line (optional)" name="links" as="textarea" defaultValue={task.links.join("\n")} />
          <Field label="Notes (optional)" name="notes" as="textarea" maxLength={L.taskNotesMax} defaultValue={task.notes ?? ""} />
          {/* The transparent checkbox covers the whole row (44px target); the box is drawn from its checked state. */}
          <label className="has-focus-visible:ring-ring relative flex min-h-11 cursor-pointer items-center gap-3 rounded-lg has-focus-visible:ring-[3px]">
            <input
              type="checkbox"
              name="optional"
              defaultChecked={task.optional}
              className="peer absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
            />
            <span
              aria-hidden="true"
              className="border-input bg-card peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground flex size-6 shrink-0 items-center justify-center rounded-md border-2 [&>svg]:hidden peer-checked:[&>svg]:block"
            >
              <Check className="size-4" strokeWidth={3} />
            </span>
            Optional (doesn&apos;t count toward progress)
          </label>
        </RoadmapForm>
        <ConfirmAction action={deleteRoadmapTask} id={task.id} label="Delete task" confirmLabel="Delete this task for good?" />
      </div>
    </details>
  )
}

/** Add a task under one of the roadmap's milestones. */
export function AddRoadmapTask({ milestones }: { milestones: { id: string; label: string }[] }) {
  return (
    <RoadmapForm action={addRoadmapTask} label="Add task" resetOnSave>
      <div className="space-y-2">
        <Label htmlFor="new-task-milestone">Milestone</Label>
        <NativeSelect id="new-task-milestone" name="milestone_id" required>
          {milestones.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <Field label="Title" name="title" required maxLength={L.taskTitleMax} />
      <Field label="Due date (optional)" name="due_date" type="date" />
      <Field label="Link (optional)" name="links" type="url" placeholder="https://" />
      <Field label="Notes (optional)" name="notes" as="textarea" maxLength={L.taskNotesMax} />
    </RoadmapForm>
  )
}

/** Add a milestone; an empty week means unscheduled (listed last). */
export function AddMilestone({ roadmapId, maxWeek }: { roadmapId: string; maxWeek: number }) {
  return (
    <RoadmapForm action={addMilestone} label="Add milestone" resetOnSave>
      <input type="hidden" name="roadmap_id" value={roadmapId} />
      <Field label="Title" name="title" required maxLength={L.milestoneTitleMax} />
      <Field label={`Week (optional, 1–${maxWeek})`} name="week" type="number" inputMode="numeric" min={1} max={maxWeek} />
      <Field label="Notes (optional)" name="notes" as="textarea" maxLength={L.milestoneNotesMax} />
    </RoadmapForm>
  )
}

/** Edit a milestone's title, week and notes, or delete it with all its tasks. Collapsed until opened. */
export function MilestoneEditor({ milestone, maxWeek }: { milestone: Pick<RoadmapMilestone, "id" | "title" | "week" | "notes">; maxWeek: number }) {
  return (
    <details>
      <DisclosureSummary quiet>Edit milestone</DisclosureSummary>
      <div className="space-y-3 pt-1 pb-4">
        <RoadmapForm action={updateMilestone} label="Save milestone">
          <input type="hidden" name="id" value={milestone.id} />
          <Field label="Title" name="title" required maxLength={L.milestoneTitleMax} defaultValue={milestone.title} />
          <Field label={`Week (optional, 1–${maxWeek})`} name="week" type="number" inputMode="numeric" min={1} max={maxWeek} defaultValue={milestone.week ?? ""} />
          <Field label="Notes (optional)" name="notes" as="textarea" maxLength={L.milestoneNotesMax} defaultValue={milestone.notes ?? ""} />
        </RoadmapForm>
        <ConfirmAction
          action={deleteMilestone}
          id={milestone.id}
          label="Delete milestone"
          confirmLabel="Delete this milestone and all of its tasks for good? This can't be undone."
        />
      </div>
    </details>
  )
}
