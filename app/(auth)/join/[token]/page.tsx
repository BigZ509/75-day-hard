import Link from "next/link"

import { JoinSquadForm } from "@/components/domain/join-squad-form"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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
    <Card>
      <CardHeader>
        <CardTitle>
          <h1 className="text-xl">You&apos;re invited to a LOCKED75 squad</h1>
        </CardTitle>
        <CardDescription>A private group doing the 75-day challenge together.</CardDescription>
      </CardHeader>
      <CardContent>
        {user ? (
          <JoinSquadForm token={token} />
        ) : (
          <Button asChild className="h-11 w-full">
            <Link href={`/sign-in?next=${encodeURIComponent(invitePath(token))}`}>Sign in to join</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
