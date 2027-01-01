"use client"

import { Flame, PencilLine } from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { Avatar } from "@/components/domain/avatar"
import { EmptyFrame, Frame } from "@/components/domain/frame"
import { PencilLoop, PencilTick } from "@/components/domain/pencil"
import { Button } from "@/components/ui/button"
import {
  SAMPLE_CALENDAR_DAYS,
  SAMPLE_MEAL_SVG,
  SAMPLE_ROAD_SVG,
  SAMPLE_SQUAD_ROWS,
  SAMPLE_TODAY_SLOTS,
  SAMPLE_WORKOUT_SVG,
} from "@/lib/onboarding/sample-day"
import { isStandaloneDisplay } from "@/lib/onboarding/push-state"
import {
  INTRO_SEEN_COOKIE,
  INTRO_SIGN_IN_PATH,
  INTRO_START_NEXT,
  ONBOARDING_NOTIFICATIONS_PATH,
  preferenceCookie,
} from "@/lib/onboarding/state"
import { cn } from "@/lib/utils"

interface PanelMeta {
  id: string
  heading: string
  body: string
}

const PANELS: readonly PanelMeta[] = [
  {
    id: "frames",
    heading: "Eight tasks a day",
    body: "Each finished task fills a frame, for 100\u00A0XP total.",
  },
  {
    id: "squad",
    heading: "See each other's day",
    body: "Your squad's day, all in one place. You choose who sees each photo.",
  },
  {
    id: "together",
    heading: "75 days together",
    body: "A missed day never starts you over. Pick up on the next day.",
  },
]

const TODAY_PLACES: Record<string, string> = {
  workout: "col-start-1 col-end-5 row-start-1 row-end-3",
  career: "col-start-5 col-end-7 row-start-1",
  personal_growth: "col-start-5 col-end-7 row-start-2",
  movement: "col-start-1 col-end-4 row-start-3",
  nutrition: "col-start-4 col-end-7 row-start-3",
  reading: "col-start-1 col-end-3 row-start-4",
  hydration: "col-start-3 col-end-5 row-start-4",
  reflection: "col-start-5 col-end-7 row-start-4",
}

const STRIP_SLOTS = ["workout", "movement", "nutrition", "reading", "hydration", "reflection", "career", "personal_growth"] as const

function markIntroSeen() {
  if (typeof document === "undefined") return
  const secure = typeof window !== "undefined" && window.location.protocol === "https:"
  document.cookie = preferenceCookie(INTRO_SEEN_COOKIE, "1", 60 * 60 * 24 * 365, secure)
}

function usePrefersReducedMotion(): boolean {
  return React.useSyncExternalStore(
    (callback) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => {}
      const media = window.matchMedia("(prefers-reduced-motion: reduce)")
      media.addEventListener("change", callback)
      return () => media.removeEventListener("change", callback)
    },
    () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : true),
    () => true
  )
}

/**
 * Full-screen 3-panel intro at /start using the real Frame, Avatar, and Pencil components.
 * Art fills the upper stage edge to edge; text and buttons stay anchored in the same place on every panel.
 */
export function IntroFlow() {
  const router = useRouter()
  const reducedMotion = usePrefersReducedMotion()
  const [panelIndex, setPanelIndex] = React.useState(0)
  const [announcement, setAnnouncement] = React.useState("")
  const headingRef = React.useRef<HTMLHeadingElement>(null)
  const hasMovedRef = React.useRef(false)

  const doneTotal = React.useMemo(() => SAMPLE_TODAY_SLOTS.filter((slot) => slot.done).length, [])
  const [revealedCount, setRevealedCount] = React.useState(0)
  const visibleDoneCount = reducedMotion ? doneTotal : Math.min(revealedCount, doneTotal)

  // A member opening the installed Home Screen app for the first time already saw Safari; send them straight to sign-in -> notifications.
  React.useEffect(() => {
    if (typeof window !== "undefined" && isStandaloneDisplay(window)) {
      markIntroSeen()
      router.replace(`/sign-in?next=${encodeURIComponent(ONBOARDING_NOTIFICATIONS_PATH)}`)
    }
  }, [router])

  React.useEffect(() => {
    if (panelIndex !== 0 || reducedMotion) return
    let count = 0
    const timer = window.setInterval(() => {
      count += 1
      setRevealedCount(count)
      if (count >= doneTotal) window.clearInterval(timer)
    }, 280)
    return () => window.clearInterval(timer)
  }, [panelIndex, reducedMotion, doneTotal])

  const panel = PANELS[panelIndex]
  const isLast = panelIndex === PANELS.length - 1

  const goToPanel = React.useCallback((nextIndex: number) => {
    const bounded = Math.max(0, Math.min(PANELS.length - 1, nextIndex))
    if (bounded === panelIndex) return
    hasMovedRef.current = true
    setPanelIndex(bounded)
    setAnnouncement(`Panel ${bounded + 1} of ${PANELS.length}: ${PANELS[bounded].heading}`)
  }, [panelIndex])

  React.useEffect(() => {
    if (hasMovedRef.current) {
      headingRef.current?.focus()
    }
  }, [panelIndex])

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowRight" && !isLast) {
      event.preventDefault()
      goToPanel(panelIndex + 1)
    } else if (event.key === "ArrowLeft" && panelIndex > 0) {
      event.preventDefault()
      goToPanel(panelIndex - 1)
    }
  }

  function finish(destination: string) {
    markIntroSeen()
    router.push(destination)
  }

  return (
    <section
      aria-label="About LOCKED75"
      className="-mb-6 flex min-h-[calc(100dvh-5rem)] flex-col justify-between gap-4"
      onKeyDown={handleKeyDown}
    >
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Top progress row + persistent Skip action (44px target) */}
      <div className="flex shrink-0 items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-[3px]" role="group" aria-label={`Panel ${panelIndex + 1} of ${PANELS.length}`}>
          {PANELS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => goToPanel(idx)}
              aria-label={`Show panel ${idx + 1}: ${item.heading}`}
              aria-current={idx === panelIndex ? "step" : undefined}
              className="group focus-visible:ring-ring flex h-11 flex-1 items-center focus-visible:ring-2 focus-visible:outline-none"
            >
              <span
                className={cn(
                  "block h-1.5 w-full transition-colors motion-reduce:transition-none",
                  idx <= panelIndex ? "bg-foreground" : "bg-muted group-hover:bg-accent"
                )}
              />
            </button>
          ))}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => finish(INTRO_START_NEXT)}
          className="-mr-3 shrink-0"
        >
          Skip
        </Button>
      </div>

      {/* Full-bleed visual stage with one consistent height so controls never jump on any phone size */}
      <div className="flex h-[clamp(260px,calc(100dvh-23.5rem),430px)] shrink-0 flex-col">
        {panelIndex === 0 ? <SampleTodayStage visibleDoneCount={visibleDoneCount} /> : null}
        {panelIndex === 1 ? <SampleSquadStage /> : null}
        {panelIndex === 2 ? <SamplePerfectDayStage /> : null}
      </div>

      {/* Anchored bottom copy and buttons (same vertical position on all 3 panels) */}
      <div className="shrink-0 space-y-3 pb-[env(safe-area-inset-bottom)]">
        <div className="min-h-[5.5rem] space-y-1.5">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="text-[2rem] leading-[1.06] font-bold tracking-[-0.03em] focus:outline-none max-[350px]:text-[1.75rem]"
          >
            {panel.heading}
          </h1>
          <p className="text-foreground text-base leading-snug">{panel.body}</p>
        </div>

        <div className="space-y-1.5">
          <Button
            type="button"
            className="w-full"
            onClick={() => (isLast ? finish(INTRO_START_NEXT) : goToPanel(panelIndex + 1))}
          >
            {isLast ? "Get started" : "Next"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => finish(INTRO_SIGN_IN_PATH)}
          >
            I already have an account
          </Button>
          <p className="text-muted-foreground min-h-5 text-center text-sm">
            {isLast ? "Log tasks only when parked." : ""}
          </p>
        </div>
      </div>
    </section>
  )
}

/** Panel 1: Today's real asymmetric 6-column layout with 3 drawn photos and staggered fill. */
function SampleTodayStage({ visibleDoneCount }: { visibleDoneCount: number }) {
  return (
    <div className="bleed relative h-full" aria-hidden="true">
      <div className="grid h-full grid-cols-6 grid-rows-[1fr_1fr_1.15fr_0.85fr] gap-[3px]">
        {SAMPLE_TODAY_SLOTS.map((slot) => {
          const isRevealed = slot.done && slot.order <= visibleDoneCount
          const isFresh = slot.order === visibleDoneCount
          const showTitle = slot.slotId !== "career" && slot.slotId !== "personal_growth"
          return (
            <div key={slot.slotId} className={cn("relative min-h-0 min-w-0", TODAY_PLACES[slot.slotId])}>
              {isRevealed ? (
                <Frame
                  state="done"
                  slotId={slot.slotId}
                  title={showTitle ? slot.label : undefined}
                  detail={showTitle ? slot.time : undefined}
                  minute={slot.minute}
                  photo={slot.photo ? { src: slot.photo, alt: "", lazy: false } : undefined}
                  compactLabel={slot.slotId === "movement"}
                  fresh={isFresh}
                />
              ) : (
                <Frame
                  state="open"
                  slotId={slot.slotId}
                  title={slot.label}
                  detail={slot.slotId === "career" || slot.slotId === "personal_growth" ? slot.openDetail : undefined}
                  camera={slot.camera}
                >
                  {!slot.camera ? (
                    <span className="bg-foreground text-background absolute top-2 left-2 grid size-7 place-items-center rounded-full">
                      <PencilLine className="size-3.5" />
                    </span>
                  ) : null}
                </Frame>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Panel 2: Friends photo wall + reaction + "Only you" frame + invented squad strips. */
function SampleSquadStage() {
  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5" aria-hidden="true">
      <div className="bleed grid min-h-0 flex-1 grid-cols-2 gap-[3px]">
        <div className="relative min-h-0 min-w-0">
          <Frame
            state="done"
            slotId="movement"
            title="Maya"
            detail="7:32 AM"
            minute={452}
            photo={{ src: SAMPLE_ROAD_SVG, alt: "", lazy: false }}
          />
          <span className="bg-foreground text-background absolute top-2 right-2 inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-semibold tabular-nums">
            <Flame className="size-3" />
            2
          </span>
        </div>
        <div className="relative min-h-0 min-w-0">
          <Frame
            state="done"
            slotId="workout"
            title="Workout"
            detail="5:24 PM"
            minute={1044}
            photo={{ src: SAMPLE_WORKOUT_SVG, alt: "", lazy: false }}
            onlyYou
          />
        </div>
      </div>

      <div className="divide-border shrink-0 divide-y">
        {SAMPLE_SQUAD_ROWS.map((person) => (
          <div key={person.name} className="space-y-1 py-1.5 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Avatar name={person.name} avatar={person.avatar} size="small" />
                <span className="truncate text-sm font-semibold">{person.name}</span>
              </div>
              <span className="text-muted-foreground text-xs font-medium tabular-nums">{person.done} of 8</span>
            </div>
            <div className="grid h-5 grid-cols-8 gap-[2px]">
              {STRIP_SLOTS.map((slotId, index) =>
                index < person.done ? (
                  <Frame
                    key={slotId}
                    state="done"
                    slotId={slotId}
                    minute={person.minutes[index] ?? 720}
                    photo={
                      person.name === "Maya" && index === 2
                        ? { src: SAMPLE_MEAL_SVG, alt: "", lazy: false }
                        : person.name === "You" && index === 1
                          ? { src: SAMPLE_ROAD_SVG, alt: "", lazy: false }
                          : undefined
                    }
                  />
                ) : (
                  <EmptyFrame key={slotId} />
                )
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Panel 3: Large red pencil loop around a full 8-frame day, plus the 5-day strip showing Missed never resets. */
function SamplePerfectDayStage() {
  return (
    <div className="flex h-full min-h-0 flex-col gap-3.5" aria-hidden="true">
      <div className="relative mx-[-0.5rem] min-h-0 flex-1">
        <div className="absolute inset-0 grid grid-cols-6 grid-rows-[1fr_1fr_1.1fr_0.8fr] gap-[3px]">
          {SAMPLE_TODAY_SLOTS.map((slot) => (
            <div key={slot.slotId} className={cn("relative min-h-0 min-w-0", TODAY_PLACES[slot.slotId])}>
              <Frame
                state="done"
                slotId={slot.slotId}
                minute={slot.minute}
                photo={slot.photo ? { src: slot.photo, alt: "", lazy: false } : undefined}
              />
            </div>
          ))}
        </div>
        <PencilLoop animate page width={5} className="-inset-1 h-[calc(100%+0.5rem)] w-[calc(100%+0.5rem)]" />
      </div>

      <div className="grid shrink-0 grid-cols-5 gap-[3px]">
        {SAMPLE_CALENDAR_DAYS.map((entry) => (
          <div
            key={entry.day}
            className={cn(
              "relative flex h-13 flex-col items-start justify-between p-1.5",
              entry.state === "perfect" ? "bg-card border-border border" : "bg-muted"
            )}
          >
            <span className="text-xs font-semibold tabular-nums">Day {entry.day}</span>
            {entry.state === "perfect" ? (
              <PencilTick className="self-end" />
            ) : entry.state === "missed" ? (
              <span className="text-muted-foreground text-xs font-medium">Missed</span>
            ) : (
              <span className="text-muted-foreground text-xs font-medium">Next</span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
