import { LoadingBlock, LoadingRows, LoadingScreen } from "@/components/domain/loading-screen"
import { PageHeader } from "@/components/domain/page-header"

export default function RoadmapsLoading() {
  return (
    <LoadingScreen label="Loading roadmaps" title={<PageHeader title="Roadmaps">Private plans with weekly milestones. Only you can see them, and they earn no XP.</PageHeader>}>
      <LoadingRows count={2} className="h-24" />
      <div className="space-y-3">
        <LoadingBlock className="h-6 w-36" />
        <LoadingRows count={2} />
      </div>
    </LoadingScreen>
  )
}
