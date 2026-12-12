import { CircleCheck } from "lucide-react"
import Link from "next/link"
import { redirect } from "next/navigation"

import { ActionForm } from "@/components/domain/action-form"
import { SubpageHeader } from "@/components/domain/subpage-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { acceptRules } from "@/features/challenge/actions"
import { requireChallengeContext } from "@/features/challenge/require"
import { PHOTO_LOCKED_SLOTS, SLOT_LABELS } from "@/lib/challenge/slots"

export default async function RulesPage() {
  const ctx = await requireChallengeContext("/challenge/rules")
  if (!ctx.challenge || !ctx.rules) redirect("/today")
  const shared = ctx.rules.slots.filter((s) => s.track === "shared")
  const personal = ctx.rules.slots.filter((s) => s.track === "personal")
  const sum = (slots: typeof shared) => slots.reduce((total, s) => total + s.xp, 0)

  return (
    <div className="space-y-6">
      <SubpageHeader title="Challenge rules" />
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Version {ctx.rules.version} ({ctx.rules.status})</h2>
          </CardTitle>
          <CardDescription>
            Proposed rules from the LOCKED75 plan. Everyone in the squad accepts the same version, so scores stay comparable.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
            <li>75 days, each ending at local midnight in the squad&apos;s time zone.</li>
            <li>Up to 100 XP a day: {sum(shared)} shared and {sum(personal)} personal.</li>
            <li>A perfect day means every slot is done. Missing one ends the streak, not the challenge.</li>
          </ul>
          {[
            { title: "Shared commitments", slots: shared },
            { title: "Personal growth", slots: personal },
          ].map((group) => (
            <section key={group.title} aria-label={group.title} className="space-y-1">
              <h3 className="text-muted-foreground text-sm font-semibold tracking-wide uppercase">{group.title}</h3>
              <ul className="divide-border divide-y">
                {group.slots.map((slot) => (
                  <li key={slot.id} className="flex items-baseline justify-between gap-3 py-2">
                    <span>
                      {SLOT_LABELS[slot.id]?.title ?? slot.id}
                      <span className="text-muted-foreground block text-sm">
                        {SLOT_LABELS[slot.id]?.requirement}
                        {PHOTO_LOCKED_SLOTS.has(slot.id) ? " (photo proof arrives in the next batch)" : ""}
                      </span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">{slot.xp} XP</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {ctx.acceptedRules ? (
            <div className="space-y-3">
              <p className="flex items-center gap-2 text-sm font-medium">
                <CircleCheck className="text-success h-5 w-5" aria-hidden="true" />
                You accepted these rules.
              </p>
              <Button asChild variant="outline" className="h-11 w-full">
                <Link href="/challenge/goals">Your goals</Link>
              </Button>
            </div>
          ) : (
            <ActionForm action={acceptRules} fields={{ challengeId: ctx.challenge.id, version: ctx.rules.version }} label="Accept rules" pendingLabel="Accepting…" />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
