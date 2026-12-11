"use client"

import * as React from "react"
import { useTheme } from "next-themes"
import { Moon, Sun, SunMoon } from "lucide-react"

type Mode = "system" | "light" | "dark"
const NEXT: Record<Mode, Mode> = { system: "light", light: "dark", dark: "system" }
const LABEL: Record<Mode, string> = { system: "system theme", light: "light theme", dark: "dark theme" }
const ICON = { system: SunMoon, light: Sun, dark: Moon }

// True only in the browser. The saved theme isn't known on the server, so render "system" there and on the
// first client paint, then switch; this avoids a hydration mismatch without setState-in-effect.
const subscribe = () => () => {}
function useIsClient() {
  return React.useSyncExternalStore(subscribe, () => true, () => false)
}

export function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const isClient = useIsClient()
  const current: Mode = isClient && (theme === "light" || theme === "dark") ? theme : "system"
  const Icon = ICON[current]
  return (
    <button
      type="button"
      onClick={() => setTheme(NEXT[current])}
      aria-label={`Using ${LABEL[current]}. Switch to ${LABEL[NEXT[current]]}`}
      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex h-11 w-11 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none"
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
    </button>
  )
}
