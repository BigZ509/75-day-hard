import { redirect } from "next/navigation"

import { ChallengeSetupForm } from "@/components/domain/challenge-setup-form"
import { SubpageHeader } from "@/components/domain/subpage-header"
import { Card, CardContent } from "@/components/ui/card"
import { requireChallengeContext } from "@/features/challenge/require"
import { todayInZone } from "@/lib/challenge/day"
import { DEFAULT_TIME_ZONE } from "@/lib/challenge/timezones"

export default async function ChallengeSetupPage() {
  const ctx = await requireChallengeContext("/challenge/setup")
  if (!ctx.squad || ctx.squad.myRole !== "admin") redirect("/today")
  const timezone = ctx.challenge?.timezone ?? DEFAULT_TIME_ZONE
  const today = todayInZone(timezone)
  return (
    <div className="space-y-6">
      <SubpageHeader title="Set up the challenge" />
      <p className="text-muted-foreground">Pick when day 1 is and which time zone your squad&apos;s days follow.</p>
      <Card>
        <CardContent>
          <ChallengeSetupForm squadId={ctx.squad.id} minDate={today} startDate={ctx.challenge?.startDate ?? today} timezone={timezone} />
        </CardContent>
      </Card>
    </div>
  )
}
