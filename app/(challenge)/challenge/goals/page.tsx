import { redirect } from "next/navigation"

import { GoalsForm } from "@/components/domain/goals-form"
import { SubpageHeader } from "@/components/domain/subpage-header"
import { Card, CardContent } from "@/components/ui/card"
import { requireChallengeContext } from "@/features/challenge/require"
import { presetTargets } from "@/lib/challenge/presets"

export default async function GoalsPage() {
  const ctx = await requireChallengeContext("/challenge/goals")
  if (!ctx.challenge || !ctx.rules) redirect("/today")
  if (!ctx.acceptedRules) redirect("/challenge/rules")
  const current = ctx.myPending ?? ctx.myApproved
  const status = ctx.myPending
    ? "Waiting for your squad admin to approve these goals."
    : ctx.myApproved
      ? `Approved${ctx.myApproved.selfApproved ? " (self-approved as admin)" : ""}, in effect from week ${ctx.myApproved.effectiveWeek}. Changes apply from next week once approved.`
      : "Choose a starting point, adjust each goal, and send them to your squad admin."

  return (
    <div className="space-y-6">
      <SubpageHeader title="Your goals" />
      <p role="status" className="text-muted-foreground">
        {status}
      </p>
      <Card>
        <CardContent>
          <GoalsForm
            challengeId={ctx.challenge.id}
            slots={ctx.rules.slots}
            initialPreset={current?.preset ?? "student"}
            initialTargets={current?.targets ?? presetTargets("student")}
          />
        </CardContent>
      </Card>
    </div>
  )
}
