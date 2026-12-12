import { ChevronRight } from "lucide-react"
import Link from "next/link"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { ChallengeContext } from "@/features/challenge/queries"

/** Always-available way back to the challenge's rules, your goals and (admins) settings and approvals (review T-102 R2). */
export function ChallengeLinks({ ctx }: { ctx: ChallengeContext }) {
  if (!ctx.challenge || !ctx.squad) return null
  const admin = ctx.squad.myRole === "admin"
  const notStarted = Boolean(ctx.today && ctx.today < ctx.challenge.startDate)
  const links = [
    { href: "/challenge/rules", label: "Challenge rules" },
    ...(ctx.acceptedRules ? [{ href: "/challenge/goals", label: "Your goals" }] : []),
    ...(admin && notStarted ? [{ href: "/challenge/setup", label: "Challenge dates and time zone" }] : []),
    ...(admin ? [{ href: "/challenge/approvals", label: ctx.pending.length ? `Approve goals (${ctx.pending.length})` : "Approve goals" }] : []),
  ]
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Challenge</h2>
        </CardTitle>
        <CardDescription>
          Day 1: {ctx.challenge.startDate} · {ctx.challenge.timezone.replace("_", " ")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-border divide-y">
          {links.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className="focus-visible:ring-ring -mx-2 flex min-h-11 items-center justify-between rounded-md px-2 font-medium focus-visible:ring-2 focus-visible:outline-none">
                {link.label}
                <ChevronRight className="text-muted-foreground h-4 w-4" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
