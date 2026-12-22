import Link from "next/link"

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
import { requireChallengeSession } from "@/features/challenge/require"
import { getMySquads } from "@/features/squads/queries"
import { DEFAULT_HANDLE } from "@/lib/auth/validation"

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ joined?: string }> }) {
  const [{ supabase, user }, { joined }] = await Promise.all([requireChallengeSession("/profile"), searchParams])
  const [{ data: profile }, squads, pushSettings] = await Promise.all([
    supabase.from("profiles").select("handle").eq("user_id", user.id).single(),
    getMySquads(supabase, user.id),
    getPushSettings(supabase),
  ])
  const handle = profile?.handle && profile.handle !== DEFAULT_HANDLE ? profile.handle : ""
  const challenge = squads.length ? await getChallengeContext(supabase, user.id) : null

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
          <CardDescription className="break-all">Signed in as {user.email}</CardDescription>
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
        squads.map((squad) => <SquadCard key={squad.id} squad={squad} myUserId={user.id} />)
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

      <SignOutForm userId={user.id} />
    </div>
  )
}
