"use client"

import * as React from "react"
import { useTheme } from "next-themes"

type Mode = "system" | "light" | "dark"
const MODES: { mode: Mode; label: string }[] = [
  { mode: "system", label: "System" },
  { mode: "light", label: "Light" },
  { mode: "dark", label: "Dark" },
]

// True only in the browser. The saved theme isn't known on the server, so render "system" there and on the
// first client paint, then switch; this avoids a hydration mismatch without setState-in-effect.
const subscribe = () => () => {}
function useIsClient() {
  return React.useSyncExternalStore(subscribe, () => true, () => false)
}

/** System, Light or Dark (D-003), as one visible choice on You instead of a cycling icon on every screen (D7). */
export function ThemePicker() {
  const { theme, setTheme } = useTheme()
  const isClient = useIsClient()
  const current: Mode = isClient && (theme === "light" || theme === "dark") ? theme : "system"
  return (
    <fieldset>
      <legend className="sr-only">Theme</legend>
      <div className="bg-muted grid grid-cols-3 rounded-full p-1">
        {MODES.map(({ mode, label }) => (
          <label
            key={mode}
            className="has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-ring has-focus-visible:ring-offset-background relative flex min-h-11 cursor-pointer items-center justify-center rounded-full px-1 font-semibold has-focus-visible:ring-[3px] has-focus-visible:ring-offset-2"
          >
            {/* The real radio covers the whole option, so the touch target is the option (44px rule). */}
            <input
              type="radio"
              name="theme"
              value={mode}
              checked={current === mode}
              onChange={() => setTheme(mode)}
              className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full opacity-0"
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
