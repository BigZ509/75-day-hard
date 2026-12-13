"use client"

import { useRouter } from "next/navigation"
import * as React from "react"

import { describeEvent, type FeedEvent } from "@/lib/feed/format"
import { createClient } from "@/lib/supabase/client"

/**
 * Live squad updates (M2 stage E). Listens for this member's new notifications over Supabase Realtime (which applies
 * RLS, so only their own arrive), shows a short message, and refreshes the page so the feed and the unread badge
 * update without a reload. The message is built from the event the member can read anyway: slot, XP, day; nothing private.
 */
export function LiveSquad({ userId, names }: { userId: string; names: Record<string, string> }) {
  const router = useRouter()
  const [message, setMessage] = React.useState<string | null>(null)
  const [live, setLive] = React.useState(false) // Realtime confirmed it's streaming (also lets tests wait for it)
  // Names change identity on every refresh; keep them out of the subscription's dependencies so refreshing never
  // drops and re-opens the channel (events arriving in between would be missed).
  const namesRef = React.useRef(names)
  React.useEffect(() => {
    namesRef.current = names
  }, [names])

  React.useEffect(() => {
    const supabase = createClient()
    let hide: ReturnType<typeof setTimeout> | undefined
    let channel: ReturnType<typeof supabase.channel> | undefined
    let cancelled = false

    async function onNotification(eventId: string) {
      const { data: event } = await supabase
        .from("activity_events")
        .select("id, type, actor_id, payload, created_at")
        .eq("id", eventId)
        .maybeSingle()
      if (event) {
        const feedEvent: FeedEvent = {
          id: event.id,
          type: event.type,
          actorName: namesRef.current[event.actor_id as string] ?? "A squad member",
          isMe: false,
          payload: event.payload ?? {},
          createdAt: event.created_at,
        }
        setMessage(describeEvent(feedEvent).text)
        clearTimeout(hide)
        hide = setTimeout(() => setMessage(null), 5000)
      }
      router.refresh()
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
      if (channel) void supabase.removeChannel(channel)
    }
  }, [userId, router])

  return (
    <div
      role="status"
      aria-live="polite"
      data-live={live ? "ready" : "connecting"}
      className="pointer-events-none fixed inset-x-0 z-50 mx-auto flex max-w-md justify-center px-4"
      style={{ bottom: "calc(4.5rem + env(safe-area-inset-bottom))" }}
    >
      {message ? (
        <p className="bg-foreground text-background rounded-full px-4 py-2 text-sm font-medium shadow-lg">{message}</p>
      ) : null}
    </div>
  )
}
