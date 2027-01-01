import { redirect } from "next/navigation"

import { ActionForm } from "@/components/domain/action-form"
import { ScreenSection } from "@/components/domain/screen-section"
import { SubpageHeader } from "@/components/domain/subpage-header"
import { approveGoals } from "@/features/challenge/actions"
import { requireChallengeContext } from "@/features/challenge/require"
import { SLOT_LABELS } from "@/lib/challenge/slots"

export default async function ApprovalsPage() {
  const ctx = await requireChallengeContext("/challenge/approvals")
  if (!ctx.squad || ctx.squad.myRole !== "admin" || !ctx.rules) redirect("/today")
  return (
    <div className="space-y-8">
      <SubpageHeader title="Approve goals" />
      {ctx.pending.length === 0 ? (
        <p>No goals are waiting for approval.</p>
      ) : (
        ctx.pending.map((commitment) => (
          <ScreenSection
            key={commitment.id}
            title={
              <>
                {commitment.handle}
                {commitment.userId === ctx.userId ? " (you)" : ""}
              </>
            }
            description={
              <>
                {commitment.preset === "student" ? "Student" : "Trucker"} preset · version {commitment.version}
              </>
            }
            className="space-y-4"
          >
            <dl className="divide-y border-y">
              {ctx.rules!.slots.map((slot) => (
                <div key={slot.id} className="py-2.5">
                  <dt className="text-muted-foreground text-sm">{SLOT_LABELS[slot.id]?.title ?? slot.id}</dt>
                  <dd className="wrap-anywhere">
                    {commitment.targets[slot.id]?.target}
                    {commitment.targets[slot.id]?.minutes ? ` · ${commitment.targets[slot.id]!.minutes} min` : ""}
                  </dd>
                </div>
              ))}
            </dl>
            <ActionForm action={approveGoals} fields={{ commitmentId: commitment.id }} label={`Approve ${commitment.handle}'s goals`} pendingLabel="Approving…" />
          </ScreenSection>
        ))
      )}
    </div>
  )
}
