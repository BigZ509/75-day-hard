import { CircleUser } from "lucide-react"

import { ComingSoon } from "@/components/domain/coming-soon"

export default function ProfilePage() {
  return <ComingSoon title="You" ticket="T02" description="Your commitments, group rules, privacy, notifications and quiet hours." icon={CircleUser} />
}
