import { LoadingBlock, LoadingRows, LoadingScreen } from "@/components/domain/loading-screen"
import { SubpageHeader } from "@/components/domain/subpage-header"

export default function RulesLoading() {
  return (
    <LoadingScreen label="Loading the rules" title={<SubpageHeader title="Challenge rules" />}>
      <div className="space-y-3">
        <LoadingBlock className="h-6 w-48" />
        <LoadingBlock className="h-52" />
      </div>
      <div className="space-y-3">
        <LoadingBlock className="h-6 w-52" />
        <LoadingRows count={6} className="h-16" />
      </div>
    </LoadingScreen>
  )
}
