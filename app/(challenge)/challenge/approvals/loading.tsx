import { LoadingBlock, LoadingRows, LoadingScreen } from "@/components/domain/loading-screen"
import { SubpageHeader } from "@/components/domain/subpage-header"

export default function ApprovalsLoading() {
  return (
    <LoadingScreen label="Loading goals to approve" title={<SubpageHeader title="Approve goals" />}>
      <div className="space-y-4">
        <LoadingBlock className="h-6 w-32" />
        <LoadingRows count={8} className="h-16" />
      </div>
    </LoadingScreen>
  )
}
