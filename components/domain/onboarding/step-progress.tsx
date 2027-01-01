import { cn } from "@/lib/utils"

interface StepProgressProps {
  current: number
  total: number
  label?: string
  className?: string
}

/** Crisp frame-bar progress indicator ("Step 2 of 3") used across onboarding screens. */
export function StepProgress({ current, total, label, className }: StepProgressProps) {
  const text = label ?? `Step ${current} of ${total}`
  return (
    <div className={cn("space-y-2", className)} role="group" aria-label={`Progress: ${text}`}>
      <div className="flex gap-[3px]" aria-hidden="true">
        {Array.from({ length: total }, (_, index) => {
          const active = index < current
          return <span key={index} className={cn("h-1.5 flex-1", active ? "bg-foreground" : "bg-muted")} />
        })}
      </div>
      <p className="text-muted-foreground text-sm font-medium tabular-nums">{text}</p>
    </div>
  )
}
