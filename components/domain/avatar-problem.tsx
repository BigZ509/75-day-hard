import { CircleAlert } from "lucide-react"

/** Why something about an avatar didn't happen. An icon and words, not a color. */
export function AvatarProblem({ children }: { children: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-sm font-medium">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {children}
    </p>
  )
}
