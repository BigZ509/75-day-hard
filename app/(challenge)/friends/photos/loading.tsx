import { EmptyFrame } from "@/components/domain/frame"
import { FriendsViews } from "@/components/domain/friends-views"
import { PageHeader } from "@/components/domain/page-header"

export default function PhotosLoading() {
  return (
    <div className="space-y-7" aria-busy="true">
      <div className="space-y-2">
        <PageHeader title="Friends" />
        <FriendsViews current="/friends/photos" />
      </div>
      <span role="status" className="sr-only">
        Loading photos
      </span>
      <div aria-hidden="true" className="space-y-2.5 motion-safe:animate-pulse">
        <div className="bg-muted h-7 w-32 rounded-full" />
        <div className="bleed grid grid-cols-3 gap-[3px]">
          {Array.from({ length: 12 }, (_, i) => (
            <EmptyFrame key={i} className="aspect-square" />
          ))}
        </div>
      </div>
    </div>
  )
}
