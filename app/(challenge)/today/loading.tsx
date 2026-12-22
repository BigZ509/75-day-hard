export default function TodayLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">locked75</h1>
        <span className="h-11 w-11" aria-hidden="true" />
      </header>
      <span role="status" className="sr-only">
        Loading today
      </span>
      <div aria-hidden="true" className="space-y-4">
        <div className="bg-muted h-24 animate-pulse rounded-xl" />
        <div className="space-y-2.5">
          <div className="bg-muted h-16 animate-pulse rounded-xl" />
          <div className="bg-muted h-16 animate-pulse rounded-xl" />
          <div className="bg-muted h-16 animate-pulse rounded-xl" />
          <div className="bg-muted h-16 animate-pulse rounded-xl" />
        </div>
      </div>
    </div>
  )
}
