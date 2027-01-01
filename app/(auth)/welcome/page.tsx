import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import { Avatar } from "@/components/domain/avatar"
import { AvatarPicker } from "@/components/domain/avatar-picker"
import { NameForm } from "@/components/domain/name-form"
import { AvatarStep } from "@/components/domain/onboarding/avatar-step"
import { SquadStep } from "@/components/domain/onboarding/squad-step"
import { StepProgress } from "@/components/domain/onboarding/step-progress"
import { getAvatarChoices } from "@/features/avatars/queries"
import { getPushSettings } from "@/features/notifications/push-queries"
import { PushStep } from "@/features/notifications/push-step"
import { getMySquads } from "@/features/squads/queries"
import { safeNext } from "@/lib/auth/redirect"
import { DEFAULT_HANDLE } from "@/lib/auth/validation"
import {
  isInviteDestination,
  isOnboardingStepCookie,
  ONBOARDING_SETUP_PATH,
  ONBOARDING_STEP_COOKIE,
  onboardingStepProgress,
  resolveOnboardingStep,
} from "@/lib/onboarding/state"
import { createClient } from "@/lib/supabase/server"

/**
 * First sign-in and guided setup:
 * - Explicit deep-link or invite `?next=...`: ask for name (and optional avatar), then go straight to `next`.
 * - Guided onboarding (`?setup=1`): Step 1 Name -> Step 2 Avatar (optional) -> Step 3 Squad -> Step 4 Notifications.
 * - Invite path after joining (`?setup=1&from=invite`): Step 3 Avatar (optional) -> Step 4 Notifications.
 * - Member of a squad without a name (the onboarding was restarted for them): Name -> Avatar (optional) -> Notifications.
 * - Existing member or Home Screen app (`?setup=1&step=notifications`): straight to notifications.
 */
export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; setup?: string; step?: string; from?: string }>
}) {
  const { next: rawNext, setup, step: requestedStep, from } = await searchParams
  const next = safeNext(rawNext)
  const fromInvite = from === "invite"
  // signInStep wraps `next` in /welcome?next=<encoded>, so check both ?setup=1 and next=/welcome?setup=1.
  const isSetup = setup === "1" || next === ONBOARDING_SETUP_PATH || next.startsWith(`${ONBOARDING_SETUP_PATH}&`)
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) {
    redirect(`/sign-in?next=${encodeURIComponent(isSetup ? (next.startsWith(ONBOARDING_SETUP_PATH) ? next : ONBOARDING_SETUP_PATH) : next)}`)
  }

  const [{ data: profile }, avatarChoices, squads, cookieStore] = await Promise.all([
    supabase.from("profiles").select("handle").eq("user_id", auth.user.id).single(),
    getAvatarChoices(supabase, auth.user.id),
    getMySquads(supabase, auth.user.id),
    cookies(),
  ])

  const hasName = Boolean(profile && profile.handle !== DEFAULT_HANDLE)
  const again = !fromInvite && (from === "again" || (!hasName && squads.length > 0))

  // Existing deep links and invite links keep their exact behavior (T-112 AC 4, auth.spec.ts, squad.spec.ts).
  if (!isSetup) {
    if (hasName) redirect(next)
    const isInvite = isInviteDestination(next)
    if (again && !isInvite) redirect(ONBOARDING_SETUP_PATH)
    return (
      <section aria-labelledby="welcome-title" className="space-y-6 pt-8">
        {isInvite ? <StepProgress current={1} total={4} label="Step 1 of 4" /> : null}
        <div className="space-y-3">
          <h1 id="welcome-title" className="text-[2.375rem] leading-none font-bold tracking-[-0.035em]">
            Welcome to LOCKED75
          </h1>
          <p>What should your squad call you?</p>
        </div>
        <div className="flex items-center gap-4">
          <Avatar name="" avatar={avatarChoices.current.avatar} size="large" />
          <div className="min-w-0 space-y-2">
            <AvatarPicker name="" choices={avatarChoices} squads={squads} triggerLabel="Choose an avatar" triggerClassName="h-12" />
            <p className="text-muted-foreground text-sm">Optional. You can do this later.</p>
          </div>
        </div>
        <NameForm next={next} submitLabel="Continue" />
      </section>
    )
  }

  const effectiveRequestedStep =
    requestedStep ?? (next.includes("step=notifications") ? "notifications" : next.includes("step=avatar") ? "avatar" : undefined)

  // If the member already has a squad and didn't specifically land on avatar (from invite, or again) or notifications, go straight to Today.
  if (
    hasName &&
    squads.length > 0 &&
    effectiveRequestedStep !== "notifications" &&
    !((fromInvite || again) && effectiveRequestedStep === "avatar")
  ) {
    redirect("/today")
  }

  const step = resolveOnboardingStep({
    hasName,
    hasAvatar: avatarChoices.current.avatar !== null,
    hasSquad: squads.length > 0,
    avatarStepDone: isOnboardingStepCookie(cookieStore.get(ONBOARDING_STEP_COOKIE)?.value) === "squad",
    requestedStep: effectiveRequestedStep,
  })
  // Saving an avatar renders this page again, and someone with an avatar would then be sent on before they saw it. With the
  // step in the address they stay until they tap Continue.
  const origin = fromInvite ? "&from=invite" : again ? "&from=again" : ""
  if (step === "avatar" && requestedStep !== "avatar") redirect(`${ONBOARDING_SETUP_PATH}${origin}&step=avatar`)
  const progress = onboardingStepProgress(step, { fromInvite, again })
  const displayName = hasName ? (profile?.handle ?? "") : ""
  const pushSettings = step === "notifications" ? await getPushSettings(supabase) : null
  const avatarNextPath = `${ONBOARDING_SETUP_PATH}${origin}&step=${origin ? "notifications" : "squad"}`

  return (
    <section aria-labelledby="welcome-title" className="space-y-5 pt-4">
      {progress ? <StepProgress current={progress.current} total={progress.total} label={progress.label} /> : null}

      {step === "name" ? (
        <>
          <div className="space-y-3">
            <h1 id="welcome-title" className="text-[2.375rem] leading-none font-bold tracking-[-0.035em]">
              Welcome to LOCKED75
            </h1>
            <p>What should your squad call you?</p>
          </div>
          <NameForm next={`${ONBOARDING_SETUP_PATH}${origin}&step=avatar`} submitLabel="Continue" />
        </>
      ) : null}

      {step === "avatar" ? (
        <>
          <div className="space-y-3">
            <h1 id="welcome-title" className="text-[2.375rem] leading-none font-bold tracking-[-0.035em]">
              Pick an avatar
            </h1>
            <p>Only your squad sees this, next to your name.</p>
          </div>
          <AvatarStep name={displayName} choices={avatarChoices} squads={squads} nextPath={avatarNextPath} />
        </>
      ) : null}

      {step === "squad" ? (
        <>
          <div className="space-y-3">
            <h1 id="welcome-title" className="text-[2.375rem] leading-none font-bold tracking-[-0.035em]">
              Join your squad
            </h1>
            <p>Every challenge runs inside a private squad.</p>
          </div>
          <SquadStep />
        </>
      ) : null}

      {step === "notifications" && pushSettings ? (
        <PushStep
          initial={pushSettings}
          publicKey={process.env.VAPID_PUBLIC_KEY || ""}
          squadName={squads[0]?.name ?? null}
        />
      ) : null}
    </section>
  )
}
