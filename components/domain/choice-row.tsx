import type * as React from "react"

import { cn } from "@/lib/utils"

/** One option in a list where you pick one. The real radio covers the whole row, so the target is the row; the dot is drawn. */
export function ChoiceRow({ children, className, ...input }: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <label className={cn("group has-focus-visible:ring-ring relative flex min-h-14 cursor-pointer items-center gap-3 rounded-lg py-2.5 has-focus-visible:ring-[3px]", className)}>
      <input type="radio" {...input} className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0 disabled:cursor-default" />
      <span aria-hidden="true" className="border-input group-has-checked:border-primary flex size-6 shrink-0 items-center justify-center rounded-full border-2">
        <span className="bg-primary size-3 rounded-full opacity-0 group-has-checked:opacity-100" />
      </span>
      <span className="min-w-0 flex-1 wrap-anywhere">{children}</span>
    </label>
  )
}
