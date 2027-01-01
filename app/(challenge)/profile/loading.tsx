import { LoadingBlock, LoadingRows, LoadingScreen } from "@/components/domain/loading-screen"
import { PageHeader } from "@/components/domain/page-header"

export default function ProfileLoading() {
  return (
    <LoadingScreen label="Loading profile" title={<PageHeader title="You" />}>
      <div>
        <div className="flex items-center gap-4">
          <LoadingBlock className="size-24 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <LoadingBlock className="h-6 w-1/2" />
            <LoadingBlock className="h-4 w-2/3" />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 *:min-w-[10.5rem] *:flex-1">
          <LoadingBlock className="h-12 rounded-full" />
          <LoadingBlock className="h-12 rounded-full" />
        </div>
      </div>
      <div>
        <LoadingBlock className="h-6 w-28" />
        <LoadingBlock className="mt-2 mb-3 h-4 w-52" />
        <LoadingRows count={3} className="gap-3.5" />
      </div>
      <div>
        <LoadingBlock className="h-6 w-40" />
        <LoadingBlock className="mt-2 mb-3 h-4 w-44" />
        <LoadingRows count={3} />
      </div>
    </LoadingScreen>
  )
}
