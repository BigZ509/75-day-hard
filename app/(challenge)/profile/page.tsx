import Link from "next/link"
import { redirect } from "next/navigation"

import { ChallengeLinks } from "@/components/domain/challenge-links"
import { CreateSquadForm } from "@/components/domain/create-squad-form"
import { NameForm } from "@/components/domain/name-form"
import { SquadCard } from "@/components/domain/squad-card"
import { ThemeToggle } from "@/components/domain/theme-toggle"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SignOutForm } from "@/components/domain/sign-out-form"
import { PushControls } from "@/features/notifications/push-controls"
import { getPushSettings } from "@/features/notifications/push-queries"
import { getChallengeContext } from "@/features/challenge/queries"
import { getMySquads } from "@/features/squads/queries"
import { DEFAULT_HANDLE } from "@/lib/auth/validation"
import { createClient } from "@/lib/supabase/server"

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ joined?: string }> }) {
  const { joined } = await searchParams
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) redirect("/sign-in?next=/profile")
  const { data: profile } = await supabase.from("profiles").select("handle").eq("user_id", auth.user.id).single()
  const handle = profile?.handle && profile.handle !== DEFAULT_HANDLE ? profile.handle : ""
  const squads = await getMySquads(supabase, auth.user.id)
  const challenge = squads.length ? await getChallengeContext(supabase, auth.user.id) : null
  const pushSettings = await getPushSettings()

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">You</h1>
        <ThemeToggle />
      </header>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Profile</h2>
          </CardTitle>
          <CardDescription className="break-all">Signed in as {auth.user.email}</CardDescription>
        </CardHeader>
        <CardContent>
          <NameForm initial={handle} />
        </CardContent>
      </Card>

      {joined && squads.length > 0 ? (
        <p role="status" className="bg-muted rounded-lg px-4 py-3 text-sm font-medium wrap-anywhere">
          You joined {squads[squads.length - 1].name}.
        </p>
      ) : null}

      {squads.length > 0 ? (
        squads.map((squad) => <SquadCard key={squad.id} squad={squad} myUserId={auth.user.id} />)
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Your squad</h2>
            </CardTitle>
            <CardDescription>Start a private squad and invite your friends. Got an invite link? Open it to join.</CardDescription>
          </CardHeader>
          <CardContent>
            <CreateSquadForm />
          </CardContent>
        </Card>
      )}

      <PushControls initial={pushSettings} publicKey={process.env.VAPID_PUBLIC_KEY || ""} />

      {challenge ? <ChallengeLinks ctx={challenge} /> : null}

      <Button asChild variant="outline" className="h-11 w-full">
        <Link href="/roadmaps">Personal roadmaps</Link>
      </Button>

      <SignOutForm userId={auth.user.id} />
    </div>
  )
}
