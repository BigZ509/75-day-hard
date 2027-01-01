import { LoadingBlock, LoadingFields, LoadingScreen } from "@/components/domain/loading-screen"
import { SubpageHeader } from "@/components/domain/subpage-header"

export default function SetupLoading() {
  return (
    <LoadingScreen label="Loading challenge settings" title={<SubpageHeader title="Set up the challenge" />}>
      <LoadingFields count={2} />
      <LoadingBlock className="h-12 rounded-full" />
    </LoadingScreen>
  )
}
