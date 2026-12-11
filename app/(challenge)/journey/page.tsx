import { CalendarDays } from "lucide-react"

import { ComingSoon } from "@/components/domain/coming-soon"

export default function JourneyPage() {
  return <ComingSoon title="Journey" ticket="T09" description="The 75-day calendar, milestone check-ins and the final recap." icon={CalendarDays} />
}
