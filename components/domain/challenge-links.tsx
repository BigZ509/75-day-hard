import { ApprovalsIcon, ChallengeDatesIcon, GoalsIcon, RulesIcon } from "@/components/domain/icons"
import { LinkRow } from "@/components/domain/link-row"
import { ScreenSection } from "@/components/domain/screen-section"
import type { ChallengeContext } from "@/features/challenge/queries"
import { formatChallengeStart } from "@/lib/challenge/challenge-date"

/** Always-available way back to the challenge's rules, your goals and (admins) settings and approvals (review T-102 R2). */
export function ChallengeLinks({ ctx }: { ctx: ChallengeContext }) {
  if (!ctx.challenge || !ctx.squad) return null
  const admin = ctx.squad.myRole === "admin"
  const notStarted = Boolean(ctx.today && ctx.today < ctx.challenge.startDate)
  const links = [
    { href: "/challenge/rules", label: "Challenge rules", icon: RulesIcon },
    ...(ctx.acceptedRules ? [{ href: "/challenge/goals", label: "Your goals", icon: GoalsIcon }] : []),
    ...(admin && notStarted ? [{ href: "/challenge/setup", label: "Challenge dates and time zone", icon: ChallengeDatesIcon }] : []),
    ...(admin ? [{ href: "/challenge/approvals", label: ctx.pending.length ? `Approve goals (${ctx.pending.length})` : "Approve goals", icon: ApprovalsIcon }] : []),
  ]
  return (
    <ScreenSection title="Challenge" description={formatChallengeStart(ctx.challenge.startDate, ctx.challenge.timezone, ctx.today)}>
      <ul className="divide-y border-y">
        {links.map((link) => (
          <li key={link.href}>
            <LinkRow {...link} />
          </li>
        ))}
      </ul>
    </ScreenSection>
  )
}
