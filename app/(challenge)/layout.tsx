import { BottomNav } from "@/components/domain/bottom-nav"
import { LiveSquad } from "@/components/domain/live-squad"
import { getUnreadCount } from "@/features/notifications/queries"
import { getCurrentSquad } from "@/features/squads/queries"
import { getAuthenticatedSession } from "@/lib/supabase/server"

/**
 * Narrow mobile column; bottom padding keeps the last item clear of the fixed tab bar and the home indicator.
 * M2 stage E: the unread count on the Friends tab, and live squad updates for signed-in members of a squad.
 */
export default async function ChallengeLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user } = await getAuthenticatedSession()
  const squad = user ? await getCurrentSquad(supabase, user.id) : null
  const unread = user && squad ? await getUnreadCount(supabase, squad.id) : 0
  const names = Object.fromEntries((squad?.members ?? []).map((m) => [m.userId, m.handle]))

  return (
    <>
      <main
        className="mx-auto min-h-dvh w-full max-w-md px-4 pt-4"
        style={{ paddingBottom: "calc(5.5rem + env(safe-area-inset-bottom))" }}
      >
        {children}
      </main>
      {user && squad ? <LiveSquad userId={user.id} squadId={squad.id} names={names} /> : null}
      <BottomNav unread={unread} />
    </>
  )
}
