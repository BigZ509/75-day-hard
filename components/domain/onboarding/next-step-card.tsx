import { ChevronRight, Clock } from "lucide-react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import type { ChallengeContext } from "@/features/challenge/queries"
import { getNextStep, type NextStepOptions } from "@/lib/onboarding/next-step"

interface NextStepCardProps {
  ctx: ChallengeContext
  options?: NextStepOptions
}

/**
 * Standalone Today section while the squad isn't ready yet.
 * Sits straight on the page with a hairline (FOUNDATION.md: no white Card wrapper).
 */
export function NextStepCard({ ctx, options }: NextStepCardProps) {
  const step = getNextStep(ctx, options)
  if (!step) return null

  return (
    <section aria-labelledby="next-step-heading" className="space-y-4 border-t pt-5">
      <div className="space-y-1.5">
        <p className="text-muted-foreground flex items-center gap-1.5 text-sm font-medium">
          {step.waiting ? <Clock className="size-4 shrink-0" aria-hidden="true" /> : null}
          {step.waiting ? "Waiting" : "Next step"}
        </p>
        <h2 id="next-step-heading" className="text-2xl leading-tight font-bold tracking-tight">
          {step.title}
        </h2>
        <p className="text-muted-foreground text-base leading-snug">{step.detail}</p>
      </div>
      {step.action ? (
        <Button asChild variant={step.waiting ? "outline" : "default"} className="w-full">
          <Link href={step.action.href}>
            {step.action.label}
            <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        </Button>
      ) : null}
    </section>
  )
}
