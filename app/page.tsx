import { redirect } from "next/navigation"

/** Today is the primary workflow (AGENTS.md), so the app opens there. */
export default function Home() {
  redirect("/today")
}
