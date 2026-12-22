export default function JourneyLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Journey</h1>
        <span className="h-11 w-11" aria-hidden="true" />
      </header>
      <span role="status" className="sr-only">
        Loading journey
      </span>
      <div aria-hidden="true" className="space-y-6">
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-muted h-20 animate-pulse rounded-lg" />
          <div className="bg-muted h-20 animate-pulse rounded-lg" />
          <div className="bg-muted h-20 animate-pulse rounded-lg" />
        </div>
        <div className="space-y-3">
          <div className="bg-muted h-6 w-20 animate-pulse rounded-md" />
          <div className="bg-muted h-64 animate-pulse rounded-xl" />
        </div>
      </div>
    </div>
  )
}
