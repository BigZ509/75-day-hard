import { LoadingBlock, LoadingRows, LoadingScreen } from "@/components/domain/loading-screen"
import { SubpageHeader } from "@/components/domain/subpage-header"

export default function RoadmapLoading() {
  return (
    <LoadingScreen label="Loading roadmap" title={<SubpageHeader title="Roadmap" back="/roadmaps" backLabel="Roadmaps" />}>
      <div className="space-y-3">
        <LoadingBlock className="h-4 w-3/4" />
        <LoadingBlock className="h-4 w-1/2" />
        <LoadingBlock className="h-2 rounded-full" />
        <LoadingBlock className="h-12 rounded-full" />
      </div>
      <div className="space-y-3">
        <LoadingBlock className="h-6 w-20" />
        <LoadingRows count={2} />
      </div>
      <div className="space-y-3">
        <LoadingBlock className="h-6 w-28" />
        <LoadingRows count={4} />
      </div>
    </LoadingScreen>
  )
}
