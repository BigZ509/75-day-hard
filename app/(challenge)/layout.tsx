import { BottomNav } from "@/components/domain/bottom-nav"
import { LiveSquad } from "@/components/domain/live-squad"
import { getUnreadCount } from "@/features/notifications/queries"
import { getMySquads } from "@/features/squads/queries"
import { createClient } from "@/lib/supabase/server"

/**
 * Narrow mobile column; bottom padding keeps the last item clear of the fixed tab bar and the home indicator.
 * M2 stage E: the unread count on the Friends tab, and live squad updates for signed-in members of a squad.
 */
export default async function ChallengeLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  const user = data.user
  const [squad] = user ? await getMySquads(supabase, user.id) : []
  const unread = user && squad ? await getUnreadCount(supabase) : 0
  const names = Object.fromEntries((squad?.members ?? []).map((m) => [m.userId, m.handle]))

  return (
    <>
      <main
        className="mx-auto min-h-dvh w-full max-w-md px-4 pt-4"
        style={{ paddingBottom: "calc(5rem + env(safe-area-inset-bottom))" }}
      >
        {children}
      </main>
      {user && squad ? <LiveSquad userId={user.id} names={names} /> : null}
      <BottomNav unread={unread} />
    </>
  )
}
