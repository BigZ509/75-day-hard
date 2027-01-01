"use client"

import { startTransition, useCallback, useEffect, useRef } from "react"

import { refreshCurrentRoute } from "@/lib/refresh-current-route"

/** Keep the current screen usable if a background read loses the connection. Catch up once when it returns. */
export function useBackgroundRefresh() {
  const pending = useRef(false)
  const refresh = useCallback(() => {
    pending.current = !navigator.onLine
    if (pending.current) return

    startTransition(async () => {
      try {
        await refreshCurrentRoute()
      } catch {
        pending.current = true
        if (navigator.onLine) console.warn("Could not refresh the current page.")
      }
    })
  }, [])

  useEffect(() => {
    function catchUp() {
      if (pending.current) refresh()
    }
    window.addEventListener("online", catchUp)
    return () => window.removeEventListener("online", catchUp)
  }, [refresh])

  return refresh
}
