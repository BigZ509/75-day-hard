import Link from "next/link"

import { JoinSquadForm } from "@/components/domain/join-squad-form"
import { Button } from "@/components/ui/button"
import { invitePath } from "@/lib/squads/validation"
import { getUser } from "@/lib/supabase/server"

/**
 * The invite link. Public (signed-out visitors get a sign-in button that brings them back here). It never shows the
 * squad's name or members before joining: outsiders learn nothing from a link (T-002 design).
 */
export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const user = await getUser()
  return (
    <section aria-labelledby="join-title" className="space-y-6 pt-10">
      <div className="space-y-3">
        <h1 id="join-title" className="text-[2.375rem] leading-none font-bold tracking-[-0.035em]">
          You&apos;re invited to a LOCKED75 squad
        </h1>
        <p>A private group doing the 75-day challenge together.</p>
      </div>
      {user ? (
        <JoinSquadForm token={token} />
      ) : (
        <Button asChild className="w-full">
          <Link href={`/sign-in?next=${encodeURIComponent(invitePath(token))}`}>Sign in to join</Link>
        </Button>
      )}
    </section>
  )
}
