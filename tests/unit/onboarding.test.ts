import { describe, expect, it, vi } from "vitest"

import type { ChallengeContext } from "@/features/challenge/queries"
import { enablePushOnDevice } from "@/features/notifications/push-device"
import { safeNext } from "@/lib/auth/redirect"
import { isPublicPath } from "@/lib/auth/routes"
import { getNextStep } from "@/lib/onboarding/next-step"
import {
  isIosDevice,
  isThisDeviceRegistered,
  resolvePushScreenState,
  shouldRedirectToPushStep,
  shouldShowPushReminder,
} from "@/lib/onboarding/push-state"
import {
  detectMobilePlatform,
  hasSeenIntro,
  INTRO_SIGN_IN_PATH,
  INTRO_START_NEXT,
  isInviteDestination,
  onboardingStepProgress,
  resolveIntroRedirect,
  resolveOnboardingStep,
  shouldShowFirstDayHint,
} from "@/lib/onboarding/state"

const BASE_CTX: ChallengeContext = {
  userId: "u-member",
  squad: {
    id: "g1",
    name: "Night Shift",
    myRole: "member",
    members: [
      { userId: "u-admin", handle: "Alice", role: "admin" },
      { userId: "u-member", handle: "Sam", role: "member" },
    ],
  },
  challenge: {
    id: "c1",
    startDate: "2027-01-05",
    timezone: "America/New_York",
    rulesVersion: 1,
  },
  rules: { version: 1, status: "proposed", slots: [] },
  today: "2027-01-01",
  acceptedRules: true,
  myApproved: {
    id: "cm1",
    userId: "u-member",
    version: 1,
    preset: "student",
    targets: { workout: "30 min" } as never,
    status: "approved",
    effectiveWeek: 1,
    selfApproved: false,
  },
  myPending: null,
  pending: [],
}

describe("intro routing rules (T-112)", () => {
  it("sends only a signed-out first visit to '/' to /start", () => {
    expect(resolveIntroRedirect({ pathname: "/", hasUser: false, introSeen: false })).toBe("/start")
    expect(resolveIntroRedirect({ pathname: "/", hasUser: false, introSeen: true })).toBeNull()
    expect(resolveIntroRedirect({ pathname: "/", hasUser: true, introSeen: false })).toBeNull()
  })

  it("never shows /start to signed-in users or repeat devices", () => {
    expect(resolveIntroRedirect({ pathname: "/start", hasUser: true, introSeen: false })).toBe("/today")
    expect(resolveIntroRedirect({ pathname: "/start", hasUser: true, introSeen: true })).toBe("/today")
    expect(resolveIntroRedirect({ pathname: "/start", hasUser: false, introSeen: true })).toBe("/sign-in")
    expect(resolveIntroRedirect({ pathname: "/start", hasUser: false, introSeen: false })).toBeNull()
  })

  it("never diverts deep links, invites, or /sign-in?next=... to /start", () => {
    const token = "a".repeat(48)
    for (const pathname of ["/today", "/friends", "/rankings", "/journey", "/profile", `/join/${token}`, "/sign-in", "/playground", "/challenge/rules"]) {
      expect(resolveIntroRedirect({ pathname, hasUser: false, introSeen: false }), pathname).toBeNull()
    }
  })

  it("marks only /start as the new public path", () => {
    expect(isPublicPath("/start")).toBe(true)
    expect(isPublicPath("/start-x")).toBe(false)
    expect(isPublicPath("/start/extra")).toBe(false)
  })

  it("reads the seen cookie strictly", () => {
    expect(hasSeenIntro("1")).toBe(true)
    expect(hasSeenIntro("0")).toBe(false)
    expect(hasSeenIntro(undefined)).toBe(false)
    expect(hasSeenIntro(null)).toBe(false)
  })

  it("keeps intro destinations strictly same-site", () => {
    expect(safeNext(INTRO_START_NEXT.split("next=")[1] ? decodeURIComponent(INTRO_START_NEXT.split("next=")[1]) : "")).toBe("/welcome?setup=1")
    expect(safeNext(INTRO_SIGN_IN_PATH)).toBe("/sign-in")
  })
})

describe("isInviteDestination", () => {
  it("matches valid 48-hex squad invite paths only", () => {
    expect(isInviteDestination(`/join/${"a".repeat(48)}`)).toBe(true)
    expect(isInviteDestination(`/join/${"0123456789abcdef".repeat(3)}?ref=1`)).toBe(true)
    expect(isInviteDestination("/join/short")).toBe(false)
    expect(isInviteDestination("/friends")).toBe(false)
    expect(isInviteDestination(null)).toBe(false)
  })
})

describe("resolveOnboardingStep", () => {
  it("always starts with name when unnamed, even if another step is requested", () => {
    expect(
      resolveOnboardingStep({ hasName: false, hasAvatar: false, hasSquad: false, avatarStepDone: true, requestedStep: "squad" })
    ).toBe("name")
  })

  it("shows optional avatar step after name until chosen or skipped", () => {
    expect(
      resolveOnboardingStep({ hasName: true, hasAvatar: false, hasSquad: false, avatarStepDone: false })
    ).toBe("avatar")
  })

  it("stays on avatar step when explicitly requested, even with an avatar or squad (invite post-join)", () => {
    expect(
      resolveOnboardingStep({ hasName: true, hasAvatar: true, hasSquad: false, avatarStepDone: false, requestedStep: "avatar" })
    ).toBe("avatar")
    expect(
      resolveOnboardingStep({ hasName: true, hasAvatar: false, hasSquad: true, avatarStepDone: false, requestedStep: "avatar" })
    ).toBe("avatar")
  })

  it("resumes at squad step once avatar is chosen or skipped", () => {
    expect(
      resolveOnboardingStep({ hasName: true, hasAvatar: true, hasSquad: false, avatarStepDone: false })
    ).toBe("squad")
    expect(
      resolveOnboardingStep({ hasName: true, hasAvatar: false, hasSquad: false, avatarStepDone: true })
    ).toBe("squad")
    expect(
      resolveOnboardingStep({ hasName: true, hasAvatar: false, hasSquad: false, avatarStepDone: false, requestedStep: "squad" })
    ).toBe("squad")
  })

  it("goes straight to notifications once the person is in a squad", () => {
    expect(
      resolveOnboardingStep({ hasName: true, hasAvatar: false, hasSquad: true, avatarStepDone: true })
    ).toBe("notifications")
  })

  it("formats visible step counts for guided and invite flows", () => {
    expect(onboardingStepProgress("name")?.label).toBe("Step 1 of 4")
    expect(onboardingStepProgress("avatar")?.label).toBe("Step 2 of 4")
    expect(onboardingStepProgress("squad")?.label).toBe("Step 3 of 4")
    expect(onboardingStepProgress("notifications")?.label).toBe("Step 4 of 4")
    expect(onboardingStepProgress("avatar", { fromInvite: true })?.label).toBe("Step 3 of 4")
    expect(onboardingStepProgress("notifications", { fromInvite: true })?.label).toBe("Step 4 of 4")
    // Restarted for someone who already has a squad: no squad step.
    expect((["name", "avatar", "notifications"] as const).map((step) => onboardingStepProgress(step, { again: true })?.label)).toEqual(["Step 1 of 3", "Step 2 of 3", "Step 3 of 3"])
  })
})

describe("per-device push rules (T-112 criterion 8)", () => {
  it("redirects from Today only when in a squad and this device has not completed the step", () => {
    expect(shouldRedirectToPushStep({ inSquad: true, pushStepSeen: false })).toBe(true)
    expect(shouldRedirectToPushStep({ inSquad: true, pushStepSeen: true })).toBe(false)
    expect(shouldRedirectToPushStep({ inSquad: false, pushStepSeen: false })).toBe(false)
  })

  it("treats push as on ONLY when server enabled, permission granted, and THIS device hash is active", () => {
    const subs = [
      { endpoint_hash: "laptop-hash", active: true },
      { endpoint_hash: "old-phone-hash", active: false },
    ]
    expect(isThisDeviceRegistered({ enabledOnServer: true, permission: "granted", currentEndpointHash: "laptop-hash", subscriptions: subs })).toBe(true)
    // Different device (e.g. phone when only laptop is registered):
    expect(isThisDeviceRegistered({ enabledOnServer: true, permission: "granted", currentEndpointHash: "phone-hash", subscriptions: subs })).toBe(false)
    // Inactive subscription on this device:
    expect(isThisDeviceRegistered({ enabledOnServer: true, permission: "granted", currentEndpointHash: "old-phone-hash", subscriptions: subs })).toBe(false)
    // Permission withdrawn later:
    expect(isThisDeviceRegistered({ enabledOnServer: true, permission: "denied", currentEndpointHash: "laptop-hash", subscriptions: subs })).toBe(false)
    // Push turned off on server:
    expect(isThisDeviceRegistered({ enabledOnServer: false, permission: "granted", currentEndpointHash: "laptop-hash", subscriptions: subs })).toBe(false)
    // No local subscription:
    expect(isThisDeviceRegistered({ enabledOnServer: true, permission: "granted", currentEndpointHash: null, subscriptions: subs })).toBe(false)
  })
})

describe("resolvePushScreenState (T-112 criterion 8)", () => {
  const base = {
    thisDeviceOn: false,
    isIos: false,
    isStandalone: false,
    serverConfigured: true,
    supported: true,
    permission: "default" as const,
  }

  it("shows already_on only when thisDeviceOn is true", () => {
    expect(resolvePushScreenState({ ...base, thisDeviceOn: true })).toBe("already_on")
  })

  it("shows ios_browser for iPhone Safari tabs, and prompt inside the Home Screen app", () => {
    expect(resolvePushScreenState({ ...base, isIos: true, isStandalone: false })).toBe("ios_browser")
    expect(resolvePushScreenState({ ...base, isIos: true, isStandalone: true })).toBe("prompt")
  })

  it("checks not_configured and unsupported before denied", () => {
    expect(resolvePushScreenState({ ...base, serverConfigured: false, permission: "denied" })).toBe("not_configured")
    expect(resolvePushScreenState({ ...base, supported: false, permission: "denied" })).toBe("unsupported")
    expect(resolvePushScreenState({ ...base, permission: "denied" })).toBe("denied")
    expect(resolvePushScreenState({ ...base, lastAttemptReason: "denied" })).toBe("denied")
    expect(resolvePushScreenState({ ...base, lastAttemptReason: "error" })).toBe("error")
  })

  it("shows prompt for Android/desktop when configured and supported", () => {
    expect(resolvePushScreenState(base)).toBe("prompt")
  })

  it("detects iOS user agents", () => {
    expect(isIosDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X)")).toBe(true)
    expect(isIosDevice("Mozilla/5.0 (Linux; Android 15; Pixel 9)")).toBe(false)
  })

  it("shows the Today reminder only when confirmed off, not dismissed, and first-day hint is hidden", () => {
    expect(shouldShowPushReminder({ deviceStatus: "checking", dismissed: false })).toBe(false)
    expect(shouldShowPushReminder({ deviceStatus: "on", dismissed: false })).toBe(false)
    expect(shouldShowPushReminder({ deviceStatus: "off", dismissed: false })).toBe(true)
    expect(shouldShowPushReminder({ deviceStatus: "off", dismissed: true })).toBe(false)
    expect(shouldShowPushReminder({ deviceStatus: "off", dismissed: false, firstDayHintVisible: true })).toBe(false)
  })
})

describe("getNextStep", () => {
  it("handles no squad", () => {
    const step = getNextStep({ ...BASE_CTX, squad: null, challenge: null, acceptedRules: false, myApproved: null })
    expect(step).toMatchObject({ id: "join-or-create-squad", waiting: false, action: { href: "/profile" } })
  })

  it("handles no challenge for admin vs member", () => {
    const memberStep = getNextStep({ ...BASE_CTX, challenge: null, acceptedRules: false, myApproved: null })
    expect(memberStep).toMatchObject({ id: "setup-challenge-waiting", waiting: true, title: "Waiting for Alice" })
    expect(memberStep?.action).toBeUndefined()

    const adminCtx: ChallengeContext = {
      ...BASE_CTX,
      squad: { ...BASE_CTX.squad!, myRole: "admin" },
      challenge: null,
      acceptedRules: false,
      myApproved: null,
    }
    expect(getNextStep(adminCtx)).toMatchObject({ id: "setup-challenge-admin", waiting: false, action: { href: "/challenge/setup" } })
  })

  it("handles rules not accepted", () => {
    expect(getNextStep({ ...BASE_CTX, acceptedRules: false, myApproved: null })).toMatchObject({
      id: "accept-rules",
      waiting: false,
      action: { href: "/challenge/rules" },
    })
  })

  it("handles choosing goals, pending member, and pending admin", () => {
    expect(getNextStep({ ...BASE_CTX, myApproved: null, myPending: null })).toMatchObject({
      id: "choose-goals",
      waiting: false,
      action: { href: "/challenge/goals" },
    })

    const pending = { ...BASE_CTX.myApproved!, status: "proposed" as const }
    expect(getNextStep({ ...BASE_CTX, myApproved: null, myPending: pending })).toMatchObject({
      id: "goals-waiting",
      waiting: true,
      title: "Waiting for Alice",
    })

    const adminCtx: ChallengeContext = {
      ...BASE_CTX,
      squad: { ...BASE_CTX.squad!, myRole: "admin" },
      myApproved: null,
      myPending: pending,
    }
    expect(getNextStep(adminCtx)).toMatchObject({
      id: "approve-own-goals",
      waiting: false,
      action: { href: "/challenge/approvals" },
    })
  })

  it("handles before day 1 and returns null when active or finished", () => {
    const tomorrow = getNextStep(BASE_CTX, { phase: "before", daysUntilStart: 1 })
    expect(tomorrow?.id).toBe("before-day-1")
    expect(tomorrow?.detail).toContain("Starts tomorrow.")

    const later = getNextStep(BASE_CTX, { phase: "before", daysUntilStart: 4 })
    expect(later?.detail).toContain("Starts in 4 days.")

    expect(getNextStep(BASE_CTX, { phase: "active" })).toBeNull()
    expect(getNextStep(BASE_CTX, { phase: "finished" })).toBeNull()
  })
})

describe("first-day hint and platform detection", () => {
  it("shows only on day 1 before the first completed task and before dismissal", () => {
    expect(shouldShowFirstDayHint({ day: 1, completedCount: 0, dismissed: false })).toBe(true)
    expect(shouldShowFirstDayHint({ day: 1, completedCount: 1, dismissed: false })).toBe(false)
    expect(shouldShowFirstDayHint({ day: 1, completedCount: 0, dismissed: true })).toBe(false)
    expect(shouldShowFirstDayHint({ day: 2, completedCount: 0, dismissed: false })).toBe(false)
  })

  it("detects iPhone/iPad as ios and everything else as android", () => {
    expect(detectMobilePlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe("ios")
    expect(detectMobilePlatform("Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)")).toBe("ios")
    expect(detectMobilePlatform("Mozilla/5.0 (Linux; Android 15; Pixel 9)")).toBe("android")
  })
})

describe("enablePushOnDevice", () => {
  const VALID_KEY = Buffer.from([4, ...Array.from({ length: 64 }, (_, i) => i + 1)]).toString("base64url")

  it("reports not_configured without calling the server when the VAPID key is missing", async () => {
    const registerOnServer = vi.fn()
    const result = await enablePushOnDevice({ publicKey: "", registerOnServer })
    expect(result).toMatchObject({ ok: false, reason: "not_configured" })
    expect(registerOnServer).not.toHaveBeenCalled()
  })

  it("reports unsupported when running outside a push-capable browser", async () => {
    const registerOnServer = vi.fn()
    const result = await enablePushOnDevice({ publicKey: VALID_KEY, registerOnServer })
    expect(result).toMatchObject({ ok: false, reason: "unsupported" })
    expect(registerOnServer).not.toHaveBeenCalled()
  })
})
