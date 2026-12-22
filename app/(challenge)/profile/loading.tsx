export default function ProfileLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">You</h1>
        <span className="h-11 w-11" aria-hidden="true" />
      </header>
      <span role="status" className="sr-only">
        Loading profile
      </span>
      <div aria-hidden="true" className="space-y-6">
        <div className="bg-muted h-36 animate-pulse rounded-xl" />
        <div className="bg-muted h-40 animate-pulse rounded-xl" />
        <div className="bg-muted h-32 animate-pulse rounded-xl" />
      </div>
    </div>
  )
}
