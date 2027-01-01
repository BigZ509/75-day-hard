import { PageHeader } from "@/components/domain/page-header"

/** The same heights as the page, so nothing jumps when it arrives. */
export default function RankingsLoading() {
  return (
    <div className="space-y-7" aria-busy="true">
      <div className="space-y-2">
        <PageHeader title="Ranks" className="flex-nowrap items-center" />
        <div aria-hidden="true" className="bg-muted h-6 w-52 animate-pulse motion-reduce:animate-none" />
      </div>
      <span role="status" className="sr-only">
        Loading rankings
      </span>
      <div aria-hidden="true" className="space-y-7">
        <div className="bg-muted h-14 w-40 animate-pulse motion-reduce:animate-none" />
        <div className="bleed divide-y border-y">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="space-y-2.5 px-4 py-4">
              <div className="bg-muted h-10 w-36 animate-pulse motion-reduce:animate-none" />
              <div className="bg-muted ml-8 h-13 animate-pulse motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
