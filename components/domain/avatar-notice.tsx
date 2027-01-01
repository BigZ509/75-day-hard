"use client"

import * as React from "react"

import { Button } from "@/components/ui/button"
import { dismissAvatarNotice } from "@/features/avatars/actions"
import type { AvatarNotice as Reason } from "@/features/avatars/queries"

const TEXT: Record<Reason, string> = {
  picture_removed: "A squad admin removed your picture, so your initial shows again. You can choose another avatar any time.",
  squad_picture_removed: "The squad picture you used was removed, so your initial shows again. You can choose another avatar any time.",
}

/** Tells a member why they're back on their initial (T-111 criterion 16). Goes away when they choose again or dismiss it. */
export function AvatarNotice({ notice }: { notice: Reason | null }) {
  const [pending, startTransition] = React.useTransition()
  if (!notice) return null
  return (
    <div role="status" className="bg-muted flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3">
      <p className="min-w-48 flex-1 text-sm">{TEXT[notice]}</p>
      <Button
        type="button"
        variant="outline"
        className="h-11"
        disabled={pending}
        // If this fails the note stays, which is all there is to say about it.
        onClick={() => startTransition(async () => void (await dismissAvatarNotice().catch(() => null)))}
      >
        Got it
      </Button>
    </div>
  )
}
