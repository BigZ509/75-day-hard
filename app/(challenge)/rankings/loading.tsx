export default function RankingsLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Ranks</h1>
        <span className="h-11 w-11" aria-hidden="true" />
      </header>
      <span role="status" className="sr-only">
        Loading rankings
      </span>
      <div aria-hidden="true" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="bg-muted size-11 animate-pulse rounded-md" />
          <div className="flex flex-col items-center gap-2">
            <div className="bg-muted h-5 w-32 animate-pulse rounded-md" />
            <div className="bg-muted h-4 w-44 animate-pulse rounded-md" />
          </div>
          <div className="bg-muted size-11 animate-pulse rounded-md" />
        </div>
        <div className="space-y-2">
          <div className="bg-muted h-14 animate-pulse rounded-xl" />
          <div className="bg-muted h-14 animate-pulse rounded-xl" />
          <div className="bg-muted h-14 animate-pulse rounded-xl" />
        </div>
      </div>
    </div>
  )
}
