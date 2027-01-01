import { PageHeader } from "@/components/domain/page-header"

/** The same heights as the page, so nothing jumps when it arrives. */
export default function JourneyLoading() {
  return (
    <div className="space-y-7" aria-busy="true">
      <PageHeader title="Journey" />
      <span role="status" className="sr-only">
        Loading journey
      </span>
      <div aria-hidden="true" className="space-y-7">
        <div className="bg-muted h-32 animate-pulse motion-reduce:animate-none" />
        <div className="space-y-3">
          <div className="bg-muted h-7 w-24 animate-pulse motion-reduce:animate-none" />
          <div className="bg-muted h-6 w-64 animate-pulse motion-reduce:animate-none" />
          <div className="bleed bg-muted aspect-7/11 animate-pulse motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  )
}
