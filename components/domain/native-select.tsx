import type * as React from "react"
import { ChevronDown } from "lucide-react"

import { cn } from "@/lib/utils"

/** The phone's own picker, drawn like the other form fields. */
export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <span className="relative block">
      <select
        className={cn(
          "border-input bg-card focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-offset-background h-12 w-full appearance-none truncate rounded-xl border pr-10 pl-3.5 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-offset-2 disabled:opacity-60",
          className
        )}
        {...props}
      />
      <ChevronDown className="text-muted-foreground pointer-events-none absolute top-1/2 right-3.5 size-5 -translate-y-1/2" aria-hidden="true" />
    </span>
  )
}
