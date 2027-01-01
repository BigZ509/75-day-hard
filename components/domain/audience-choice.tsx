"use client"

import { Check, Lock, Users, type LucideIcon } from "lucide-react"
import { useId } from "react"

import { cn } from "@/lib/utils"

interface AudienceChoiceProps {
  squadName: string
  shared: boolean
  onChange: (shared: boolean) => void
  disabled?: boolean
}

/** Who sees a task photo: the squad, or only its author. Two plain choices, never a hidden default. */
export function AudienceChoice({ squadName, shared, onChange, disabled }: AudienceChoiceProps) {
  const name = useId()
  const options: { value: boolean; icon: LucideIcon; title: string; note: string }[] = [
    { value: true, icon: Users, title: squadName, note: "Your squad can see it and react." },
    { value: false, icon: Lock, title: "Only you", note: "Friends just see the task is done." },
  ]
  return (
    <fieldset disabled={disabled} className="min-w-0 disabled:opacity-60">
      <legend className="pb-2 font-semibold">Who sees this photo?</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map(({ value, icon: Icon, title, note }) => (
          <label
            key={title}
            className={cn(
              "has-focus-visible:ring-ring relative min-w-0 cursor-pointer rounded-2xl p-3 inset-ring has-focus-visible:ring-3 has-focus-visible:ring-offset-2",
              shared === value ? "bg-card inset-ring-3 inset-ring-foreground" : "inset-ring-input"
            )}
          >
            <input
              type="radio"
              name={name}
              checked={shared === value}
              onChange={() => onChange(value)}
              className="absolute inset-0 size-full cursor-pointer appearance-none rounded-2xl opacity-0"
              aria-label={title}
              aria-describedby={`${name}-${value}`}
            />
            <span className="flex items-start gap-1.5 leading-tight font-semibold">
              <Icon className="size-4.5 shrink-0" aria-hidden="true" />
              <span className="line-clamp-2 min-w-0 flex-1 wrap-anywhere">{title}</span>
              <Check className={cn("size-4.5 shrink-0", shared !== value && "invisible")} aria-hidden="true" />
            </span>
            <span id={`${name}-${value}`} className="text-muted-foreground mt-1 block text-sm leading-snug">
              {note}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
