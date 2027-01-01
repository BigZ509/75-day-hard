import { LoadingBlock, LoadingFields, LoadingScreen } from "@/components/domain/loading-screen"
import { SubpageHeader } from "@/components/domain/subpage-header"

export default function GoalsLoading() {
  return (
    <LoadingScreen label="Loading your goals" title={<SubpageHeader title="Your goals" />}>
      <div>
        <LoadingBlock className="mb-3 h-6 w-28" />
        <div className="grid grid-cols-2 gap-3">
          <LoadingBlock className="h-32 rounded-2xl" />
          <LoadingBlock className="h-32 rounded-2xl" />
        </div>
      </div>
      <LoadingFields count={4} fieldClassName="h-16" />
    </LoadingScreen>
  )
}
