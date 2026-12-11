import type { LucideIcon } from "lucide-react"

/** Placeholder for a tab that isn't built yet: says so plainly instead of showing fake content. */
export function ComingSoon({ title, ticket, description, icon: Icon }: { title: string; ticket: string; description: string; icon: LucideIcon }) {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <div className="bg-card flex flex-col items-center gap-3 rounded-2xl border px-6 py-10 text-center">
        <Icon className="text-muted-foreground h-8 w-8" aria-hidden="true" />
        <p className="text-base font-medium">Not built yet: arrives in {ticket}</p>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
    </div>
  )
}
