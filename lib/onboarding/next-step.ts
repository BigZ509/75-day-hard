import type { ChallengeContext } from "@/features/challenge/queries"
import { dateKeyToLocalDate } from "@/lib/challenge/day"

export interface NextStepInfo {
  id:
    | "join-or-create-squad"
    | "setup-challenge-admin"
    | "setup-challenge-waiting"
    | "accept-rules"
    | "choose-goals"
    | "approve-own-goals"
    | "goals-waiting"
    | "before-day-1"
  title: string
  detail: string
  waiting: boolean
  action?: {
    label: string
    href: string
  }
}

export interface NextStepOptions {
  phase?: "before" | "active" | "finished"
  daysUntilStart?: number
}

/** In a squad with a challenge, rules accepted and goals approved: Today shows days instead of the next step. */
export const setupDone = (ctx: ChallengeContext): boolean => Boolean(ctx.squad && ctx.challenge && ctx.acceptedRules && ctx.myApproved)

/**
 * Picks the single next thing to do (or who it is waiting for) while a squad isn't ready for Day 1.
 * Leaves the existing setup steps and rules unchanged. Returns null once the challenge is active or finished.
 */
export function getNextStep(ctx: ChallengeContext, options: NextStepOptions = {}): NextStepInfo | null {
  const admin = ctx.squad?.myRole === "admin"
  const adminName = ctx.squad?.members.find((m) => m.role === "admin")?.handle ?? "your squad admin"

  if (!ctx.squad) {
    return {
      id: "join-or-create-squad",
      title: "Join or start a squad",
      detail: "Ask a friend for their invite link and open it, or start your own squad.",
      waiting: false,
      action: { label: "Set up your squad", href: "/profile" },
    }
  }

  if (!ctx.challenge) {
    if (admin) {
      return {
        id: "setup-challenge-admin",
        title: "Set up the challenge",
        detail: "Pick day 1 and your squad's time zone so everyone can get ready.",
        waiting: false,
        action: { label: "Set day 1", href: "/challenge/setup" },
      }
    }
    return {
      id: "setup-challenge-waiting",
      title: `Waiting for ${adminName}`,
      detail: `${adminName} will pick day 1 and your squad's time zone.`,
      waiting: true,
    }
  }

  if (!ctx.acceptedRules) {
    return {
      id: "accept-rules",
      title: "Accept the rules",
      detail: "Everyone in your squad agrees to the same rules before day 1.",
      waiting: false,
      action: { label: "Review rules", href: "/challenge/rules" },
    }
  }

  if (!ctx.myApproved) {
    if (ctx.myPending) {
      if (admin) {
        return {
          id: "approve-own-goals",
          title: "Approve your goals",
          detail: "You're the squad admin. Review your pending goals to finish setup.",
          waiting: false,
          action: { label: "Review approvals", href: "/challenge/approvals" },
        }
      }
      return {
        id: "goals-waiting",
        title: `Waiting for ${adminName}`,
        detail: `${adminName} needs to approve your goals before day 1.`,
        waiting: true,
      }
    }
    return {
      id: "choose-goals",
      title: "Choose your goals",
      detail: "Pick targets that fit your schedule and send them for approval.",
      waiting: false,
      action: { label: "Choose goals", href: "/challenge/goals" },
    }
  }

  if (options.phase === "before") {
    const startLabel = dateKeyToLocalDate(ctx.challenge.startDate).toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    })
    const when =
      options.daysUntilStart === 1
        ? "Starts tomorrow."
        : typeof options.daysUntilStart === "number" && options.daysUntilStart > 1
          ? `Starts in ${options.daysUntilStart} days.`
          : "Almost time."
    return {
      id: "before-day-1",
      title: `Day 1 is ${startLabel}`,
      detail: `${when} Your goals are approved and ready.`,
      waiting: true,
      action: { label: "Review your goals", href: "/challenge/goals" },
    }
  }

  return null
}
