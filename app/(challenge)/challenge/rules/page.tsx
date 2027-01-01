import { Check } from "lucide-react"
import Link from "next/link"
import { redirect } from "next/navigation"

import { ActionForm } from "@/components/domain/action-form"
import { ScreenSection } from "@/components/domain/screen-section"
import { SubpageHeader } from "@/components/domain/subpage-header"
import { Button } from "@/components/ui/button"
import { acceptRules } from "@/features/challenge/actions"
import { requireChallengeContext } from "@/features/challenge/require"
import { SLOT_LABELS } from "@/lib/challenge/slots"

export default async function RulesPage() {
  const ctx = await requireChallengeContext("/challenge/rules")
  if (!ctx.challenge || !ctx.rules) redirect("/today")
  const shared = ctx.rules.slots.filter((s) => s.track === "shared")
  const personal = ctx.rules.slots.filter((s) => s.track === "personal")
  const sum = (slots: typeof shared) => slots.reduce((total, s) => total + s.xp, 0)

  return (
    <div className="space-y-8">
      <SubpageHeader title="Challenge rules" />
      <ScreenSection
        title={
          <>
            Version {ctx.rules.version} ({ctx.rules.status})
          </>
        }
        description="Proposed rules from the LOCKED75 plan. Everyone in the squad accepts the same version, so scores stay comparable."
      >
        <ul className="list-disc space-y-1.5 pl-5">
          <li>75 days, each ending at local midnight in the squad&apos;s time zone.</li>
          <li>
            Up to 100 XP a day: {sum(shared)} shared and {sum(personal)} personal.
          </li>
          <li>A perfect day means every slot is done. Missing one ends the streak, not the challenge.</li>
        </ul>
      </ScreenSection>
      {[
        { title: "Shared commitments", slots: shared },
        { title: "Personal growth", slots: personal },
      ].map((group) => (
        <ScreenSection key={group.title} title={group.title}>
          <ul className="divide-y border-y">
            {group.slots.map((slot) => (
              <li key={slot.id} className="flex min-h-14 items-center justify-between gap-3 py-2.5">
                <span className="min-w-0">
                  <span className="font-semibold">{SLOT_LABELS[slot.id]?.title ?? slot.id}</span>
                  <span className="text-muted-foreground block text-sm">{SLOT_LABELS[slot.id]?.requirement}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{slot.xp} XP</span>
              </li>
            ))}
          </ul>
        </ScreenSection>
      ))}
      {ctx.acceptedRules ? (
        <div className="space-y-4">
          <p className="flex items-center gap-2 font-semibold">
            <Check className="size-5 shrink-0" aria-hidden="true" />
            You accepted these rules.
          </p>
          <Button asChild variant="outline" className="w-full">
            <Link href="/challenge/goals">Your goals</Link>
          </Button>
        </div>
      ) : (
        <ActionForm action={acceptRules} fields={{ challengeId: ctx.challenge.id, version: ctx.rules.version }} label="Accept rules" pendingLabel="Accepting…" />
      )}
    </div>
  )
}
