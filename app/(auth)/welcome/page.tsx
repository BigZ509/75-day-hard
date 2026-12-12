import { redirect } from "next/navigation"

import { NameForm } from "@/components/domain/name-form"
import { safeNext } from "@/lib/auth/redirect"
import { DEFAULT_HANDLE } from "@/lib/auth/validation"
import { createClient } from "@/lib/supabase/server"

/** First sign-in only: ask for the name the squad will see, then continue where the user was going. */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next)
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) redirect(`/sign-in?next=${encodeURIComponent(next)}`)
  const { data: profile } = await supabase.from("profiles").select("handle").eq("user_id", auth.user.id).single()
  if (profile && profile.handle !== DEFAULT_HANDLE) redirect(next)

  return (
    <section aria-labelledby="welcome-title" className="space-y-6">
      <div className="space-y-2">
        <h1 id="welcome-title" className="text-2xl font-semibold tracking-tight">
          Welcome to LOCKED75
        </h1>
        <p className="text-muted-foreground">What should your squad call you?</p>
      </div>
      <NameForm next={next} submitLabel="Continue" />
    </section>
  )
}
