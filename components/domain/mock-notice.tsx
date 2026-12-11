import { FlaskConical } from "lucide-react"

/** Makes mock content impossible to mistake for real progress (AGENTS.md: never declare mock functionality real). */
export function MockNotice({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="note"
      className="border-warning bg-warning/15 text-foreground flex items-start gap-2 rounded-lg border border-dashed px-3 py-2 text-sm"
    >
      <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}
