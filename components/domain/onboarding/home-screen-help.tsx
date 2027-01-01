"use client"

import * as React from "react"
import { MoreVertical, Share, Smartphone } from "lucide-react"

import { detectMobilePlatform } from "@/lib/onboarding/state"
import { cn } from "@/lib/utils"

interface HomeScreenHelpProps {
  /** Optional override for tests and previews. */
  defaultPlatform?: "ios" | "android"
  className?: string
}

/**
 * Optional instructions for adding LOCKED75 to the Home Screen on iPhone or Android.
 */
export function HomeScreenHelp({ defaultPlatform, className }: HomeScreenHelpProps) {
  const [selected, setSelected] = React.useState<"ios" | "android" | null>(defaultPlatform ?? null)
  const detected = React.useSyncExternalStore(
    () => () => {},
    () => (typeof navigator !== "undefined" ? detectMobilePlatform(navigator.userAgent) : "ios"),
    () => "ios" as const
  )
  const platform = selected ?? detected

  function onTabKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault()
      setSelected(platform === "ios" ? "android" : "ios")
    }
  }

  return (
    <section aria-labelledby="home-screen-heading" className={cn("bg-card space-y-4 rounded-2xl p-4", className)}>
      <div className="flex items-start gap-3">
        <Smartphone className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <h2 id="home-screen-heading" className="text-lg leading-tight font-bold tracking-tight">
            Add to Home Screen
          </h2>
          <p className="text-muted-foreground text-sm">
            Optional. On iPhone, notifications only work after adding LOCKED75 to your Home Screen.
          </p>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Phone type"
        className="bg-muted grid grid-cols-2 gap-1 rounded-full p-1"
        onKeyDown={onTabKeyDown}
      >
        {(["ios", "android"] as const).map((item) => {
          const active = platform === item
          return (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`home-screen-panel-${item}`}
              id={`home-screen-tab-${item}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setSelected(item)}
              className={cn(
                "focus-visible:ring-ring min-h-11 rounded-full px-4 text-base font-semibold transition-colors focus-visible:ring-2 focus-visible:outline-none motion-reduce:transition-none",
                active ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-accent"
              )}
            >
              {item === "ios" ? "iPhone" : "Android"}
            </button>
          )
        })}
      </div>

      {platform === "ios" ? (
        <div id="home-screen-panel-ios" role="tabpanel" aria-labelledby="home-screen-tab-ios" className="space-y-3">
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-snug">
            <li>
              Open this page in Safari and tap the Share{" "}
              <span className="whitespace-nowrap">
                button (<Share className="inline size-3.5 align-[-2px]" aria-hidden="true" />).
              </span>
            </li>
            <li>Scroll down and tap <span className="font-semibold">Add to Home Screen</span>.</li>
            <li>Tap <span className="font-semibold">Add</span> in the top right.</li>
          </ol>
        </div>
      ) : (
        <div id="home-screen-panel-android" role="tabpanel" aria-labelledby="home-screen-tab-android" className="space-y-3">
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-snug">
            <li>
              Open this page in Chrome and tap the menu{" "}
              <span className="whitespace-nowrap">
                button (<MoreVertical className="inline size-3.5 align-[-2px]" aria-hidden="true" />).
              </span>
            </li>
            <li>Tap <span className="font-semibold">Add to Home screen</span> or <span className="font-semibold">Install app</span>.</li>
            <li>Tap <span className="font-semibold">Install</span> to confirm.</li>
          </ol>
        </div>
      )}
    </section>
  )
}
