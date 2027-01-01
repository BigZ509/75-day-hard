import { EmptyFrame } from "@/components/domain/frame"
import { FriendsViews } from "@/components/domain/friends-views"
import { PageHeader } from "@/components/domain/page-header"

/** The shape of the squad's day: name lines above rows of empty frames. */
export default function FriendsLoading() {
  return (
    <div className="space-y-7" aria-busy="true">
      <div className="space-y-2">
        <PageHeader title="Friends" />
        <FriendsViews current="/friends" />
      </div>
      <span role="status" className="sr-only">
        Loading squad activity
      </span>
      <div aria-hidden="true" className="space-y-2 motion-safe:animate-pulse">
        <div className="bg-muted h-7 w-40 rounded-full" />
        <div className="space-y-1">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="py-1.5">
              <div className="flex h-7 items-center gap-2">
                <div className="bg-muted size-7 rounded-full" />
                <div className="bg-muted h-4 w-20 rounded-full" />
                <div className="bg-muted ml-auto h-3.5 w-12 rounded-full" />
              </div>
              <div className="mt-2.5 grid grid-cols-8 gap-[2px]">
                {Array.from({ length: 8 }, (_, frame) => (
                  <EmptyFrame key={frame} className="aspect-square" />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
