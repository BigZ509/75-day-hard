import { redirect } from "next/navigation"

import { ActionForm } from "@/components/domain/action-form"
import { SubpageHeader } from "@/components/domain/subpage-header"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { approveGoals } from "@/features/challenge/actions"
import { requireChallengeContext } from "@/features/challenge/require"
import { SLOT_LABELS } from "@/lib/challenge/slots"

export default async function ApprovalsPage() {
  const ctx = await requireChallengeContext("/challenge/approvals")
  if (!ctx.squad || ctx.squad.myRole !== "admin" || !ctx.rules) redirect("/today")
  return (
    <div className="space-y-6">
      <SubpageHeader title="Approve goals" />
      {ctx.pending.length === 0 ? (
        <p className="text-muted-foreground">No goals are waiting for approval.</p>
      ) : (
        ctx.pending.map((commitment) => (
          <Card key={commitment.id}>
            <CardHeader>
              <CardTitle>
                <h2>
                  {commitment.handle}
                  {commitment.userId === ctx.userId ? " (you)" : ""}
                </h2>
              </CardTitle>
              <CardDescription>
                {commitment.preset === "student" ? "Student" : "Trucker"} preset · version {commitment.version}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <dl className="divide-border divide-y text-sm">
                {ctx.rules!.slots.map((slot) => (
                  <div key={slot.id} className="grid grid-cols-[7rem_1fr] gap-3 py-2">
                    <dt className="text-muted-foreground">{SLOT_LABELS[slot.id]?.title ?? slot.id}</dt>
                    <dd className="min-w-0 break-words">
                      {commitment.targets[slot.id]?.target}
                      {commitment.targets[slot.id]?.minutes ? ` · ${commitment.targets[slot.id]!.minutes} min` : ""}
                    </dd>
                  </div>
                ))}
              </dl>
              <ActionForm action={approveGoals} fields={{ commitmentId: commitment.id }} label={`Approve ${commitment.handle}'s goals`} pendingLabel="Approving…" />
            </CardContent>
          </Card>
        ))
      )}
    </div>
  )
}
