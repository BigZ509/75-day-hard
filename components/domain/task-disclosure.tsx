"use client"

import { ChevronDown } from "lucide-react"
import { useId, useState } from "react"

import { cn } from "@/lib/utils"

/**
 * The expandable tasks of one feed card. `single` means there is only one task, so there is nothing to expand. The
 * children stay mounted in the same place either way: when a friend finishes a second task while you are writing a
 * comment on the first, the live refresh keeps the card open and your draft in it.
 */
export function TaskDisclosure({ label, single, children }: { label: string; single: boolean; children: React.ReactNode }) {
  const id = useId()
  const [open, setOpen] = useState(single)
  return (
    <>
      {single ? null : (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="focus-visible:ring-ring flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg text-left font-semibold focus-visible:ring-3 focus-visible:outline-none"
        >
          <span className="flex-1">{label}</span>
          <ChevronDown aria-hidden="true" className={cn("size-5 shrink-0 motion-safe:transition-transform", open && "rotate-180")} />
        </button>
      )}
      <div id={id} hidden={!single && !open}>
        {children}
      </div>
    </>
  )
}
