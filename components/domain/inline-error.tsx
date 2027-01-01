import { TriangleAlert } from "lucide-react"

import { cn } from "@/lib/utils"

/** A small error next to the control it belongs to: an icon and words, never red (red marks a perfect day). */
export function InlineError({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p role="alert" className={cn("text-foreground flex items-start gap-2 text-sm font-medium", className)}>
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </p>
  )
}
