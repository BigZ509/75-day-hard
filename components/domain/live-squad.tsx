"use client"

import * as React from "react"

import { describeEvent, type FeedEvent } from "@/lib/feed/format"
import { createClient } from "@/lib/supabase/client"
import { useBackgroundRefresh } from "@/lib/use-background-refresh"
import { refreshTogether } from "@/lib/util/together"

/**
 * Live squad updates (M2 stage E). Listens for this member's new notifications over Supabase Realtime (which applies
 * RLS, so only their own arrive), shows a short message, and refreshes the page so the feed and the unread badge
 * update without a reload. The message is about the squad on screen only, and is built from the few fields it needs: a
 * closed day's event also lists what each member missed, which must not reach the browser (T-113).
 */
export function LiveSquad({ userId, squadId, names }: { userId: string; squadId: string; names: Record<string, string> }) {
  const refresh = useBackgroundRefresh()
  const [message, setMessage] = React.useState<string | null>(null)
  const [live, setLive] = React.useState(false) // Realtime confirmed it's streaming (also lets tests wait for it)
  // Names change identity on every refresh; keep them and the squad out of the subscription's dependencies so refreshing
  // never drops and re-opens the channel (events arriving in between would be missed).
  const squadRef = React.useRef({ squadId, names })
  React.useEffect(() => {
    squadRef.current = { squadId, names }
  }, [squadId, names])

  React.useEffect(() => {
    const supabase = createClient()
    let hide: ReturnType<typeof setTimeout> | undefined
    let channel: ReturnType<typeof supabase.channel> | undefined
    let cancelled = false
    // Five friends finishing at once must not mean five page refreshes in a row (criterion 52).
    const refreshes = refreshTogether(refresh)

    async function onNotification(eventId: string) {
      const done = refreshes.begin()
      const { data: event } = await supabase
        .from("activity_events")
        .select("id, group_id, type, actor_id, created_at, slot_id:payload->slot_id, day:payload->day, created_squad:payload->created_squad")
        .eq("id", eventId)
        .maybeSingle()
        .then((answer) => answer, () => ({ data: null })) // the refresh shows it even if this read failed
      if (cancelled) return
      if (event && event.group_id === squadRef.current.squadId) {
        const feedEvent: FeedEvent = {
          id: event.id,
          type: event.type,
          actorName: squadRef.current.names[event.actor_id as string] ?? "A squad member",
          isMe: false,
          payload: { slot_id: event.slot_id, day: event.day, created_squad: event.created_squad },
          createdAt: event.created_at,
        }
        setMessage(describeEvent(feedEvent).text)
        clearTimeout(hide)
        hide = setTimeout(() => setMessage(null), 5000)
      }
      done()
    }

    async function start() {
      // Realtime must carry the member's token, not just the publishable key, or RLS lets nothing through. The session
      // loads from cookies asynchronously, so set it explicitly before subscribing (supabase-js keeps it fresh after).
      const { data } = await supabase.auth.getSession()
      if (cancelled || !data.session) return
      await supabase.realtime.setAuth(data.session.access_token)
      if (cancelled) return
      channel = supabase
        .channel(`inbox-${userId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` }, (change) => {
          void onNotification((change.new as { event_id: string }).event_id)
        })
        .on("system", {}, (status: { extension?: string; status?: string }) => {
          if (status.extension === "postgres_changes" && status.status === "ok") setLive(true)
        })
        .subscribe()
    }

    void start()
    return () => {
      cancelled = true
      clearTimeout(hide)
      refreshes.stop()
      if (channel) void supabase.removeChannel(channel)
    }
  }, [userId, refresh])

  return (
    <div
      role="status"
      aria-live="polite"
      data-live={live ? "ready" : "connecting"}
      className="pointer-events-none fixed inset-x-0 z-50 mx-auto flex max-w-md justify-center px-4"
      style={{ bottom: "calc(4.75rem + env(safe-area-inset-bottom))" }}
    >
      {message ? (
        <p className="bg-foreground text-background rounded-full px-5 py-3 font-semibold shadow-lg">{message}</p>
      ) : null}
    </div>
  )
}
