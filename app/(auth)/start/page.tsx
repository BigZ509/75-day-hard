import { redirect } from "next/navigation"

import { IntroFlow } from "@/components/domain/onboarding/intro-flow"
import { getUser } from "@/lib/supabase/server"

/** Public 3-panel intro for first-time signed-out visitors. Signed-in users go straight to Today. */
export default async function StartPage() {
  const user = await getUser()
  if (user) redirect("/today")
  return <IntroFlow />
}
