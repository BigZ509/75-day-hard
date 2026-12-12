import { ChevronRight, CircleCheck, Circle } from "lucide-react"
import Link from "next/link"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { ChallengeContext } from "@/features/challenge/queries"

interface Step {
  label: string
  done: boolean
  href?: string
  waiting?: string
}

/** What the signed-in user still has to do before the challenge works for them, in order. */
export function setupSteps(ctx: ChallengeContext): Step[] {
  const admin = ctx.squad?.myRole === "admin"
  const adminName = ctx.squad?.members.find((m) => m.role === "admin")?.handle ?? "your squad admin"
  return [
    { label: "Join or create a squad", done: Boolean(ctx.squad), href: "/profile" },
    {
      label: "Set up the challenge",
      done: Boolean(ctx.challenge),
      href: admin ? "/challenge/setup" : undefined,
      waiting: admin ? undefined : `Waiting for ${adminName} to set it up.`,
    },
    { label: "Accept the rules", done: ctx.acceptedRules, href: ctx.challenge ? "/challenge/rules" : undefined },
    {
      label: "Choose your goals",
      done: Boolean(ctx.myApproved),
      href: ctx.acceptedRules ? "/challenge/goals" : undefined,
      waiting: ctx.myPending ? `Waiting for ${admin ? "your approval (you're the admin)" : `${adminName} to approve`}.` : undefined,
    },
  ]
}

export function SetupChecklist({ ctx }: { ctx: ChallengeContext }) {
  const steps = setupSteps(ctx)
  const next = steps.findIndex((s) => !s.done)
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Get ready</h2>
        </CardTitle>
        <CardDescription>A few steps before day 1. You can come back any time.</CardDescription>
      </CardHeader>
      <CardContent>
        <ol aria-label="Setup steps" className="divide-border divide-y">
          {steps.map((step, index) => {
            const Icon = step.done ? CircleCheck : Circle
            const content = (
              <>
                <Icon className={step.done ? "text-success h-5 w-5 shrink-0" : "text-muted-foreground h-5 w-5 shrink-0"} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className={step.done ? "text-muted-foreground" : "font-medium"}>{step.label}</span>
                  <span className="sr-only">{step.done ? " (done)" : ""}</span>
                  {!step.done && step.waiting && index === next ? <span className="text-muted-foreground block text-sm">{step.waiting}</span> : null}
                </span>
              </>
            )
            return (
              <li key={step.label}>
                {!step.done && step.href && index === next && !step.waiting ? (
                  <Link href={step.href} className="focus-visible:ring-ring -mx-2 flex min-h-11 items-center gap-3 rounded-md px-2 py-2 focus-visible:ring-2 focus-visible:outline-none">
                    {content}
                    <ChevronRight className="text-muted-foreground h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <div className="flex min-h-11 items-center gap-3 py-2">{content}</div>
                )}
              </li>
            )
          })}
        </ol>
      </CardContent>
    </Card>
  )
}
