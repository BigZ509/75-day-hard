"use client"

import { Check } from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { Avatar } from "@/components/domain/avatar"
import { AvatarPicker } from "@/components/domain/avatar-picker"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { chooseAvatar } from "@/features/avatars/actions"
import type { AvatarChoices } from "@/features/avatars/queries"
import { AVATAR_CHARACTERS, AVATAR_ERRORS, AVATAR_THINGS } from "@/lib/avatars"
import { ONBOARDING_STEP_COOKIE, preferenceCookie } from "@/lib/onboarding/state"
import { cn } from "@/lib/utils"

interface AvatarStepProps {
  name: string
  choices: AvatarChoices
  squads: { id: string; name: string }[]
  nextPath?: string
}

/**
 * Step 2 of 4 (or Step 3 of 4 on invite flow): shows all 12 character avatars right on the page for one-tap selection,
 * a live large preview, and a "More" button opening lane B's full AvatarPicker (things + photo upload).
 */
export function AvatarStep({ name, choices, squads, nextPath = "/welcome?setup=1&step=squad" }: AvatarStepProps) {
  const router = useRouter()
  const [optimisticAvatar, setOptimisticAvatar] = React.useOptimistic<string | null, string | null>(
    choices.current.avatar,
    (_current, next) => next
  )
  const [error, setError] = React.useState("")
  const [notice, setNotice] = React.useState("")
  const [pending, startTransition] = React.useTransition()

  const { avatar: serverAvatar, uploaded: serverUploaded } = choices.current
  const selectedLabel = React.useMemo(() => {
    if (!optimisticAvatar) return "Your initial"
    if (serverUploaded && optimisticAvatar === serverAvatar) return "Your picture"
    return (
      AVATAR_CHARACTERS.find((item) => item.id === optimisticAvatar)?.name ??
      AVATAR_THINGS.find((item) => item.id === optimisticAvatar)?.name ??
      "Your initial"
    )
  }, [optimisticAvatar, serverAvatar, serverUploaded])

  function pick(id: string) {
    if (pending) return
    setError("")
    setNotice("")
    startTransition(async () => {
      setOptimisticAvatar(id)
      const result = await chooseAvatar(id).catch(() => ({ ok: false as const, error: "failed" as const }))
      if (!result.ok) {
        setError(AVATAR_ERRORS[result.error])
        return
      }
      const pickedName = AVATAR_CHARACTERS.find((item) => item.id === id)?.name ?? "Avatar"
      setNotice(`${pickedName} selected.`)
      router.refresh()
    })
  }

  function goToSquad() {
    const secure = typeof window !== "undefined" && window.location.protocol === "https:"
    document.cookie = preferenceCookie(ONBOARDING_STEP_COOKIE, "squad", 60 * 60 * 24 * 30, secure)
    router.push(nextPath)
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <Avatar name={name} avatar={optimisticAvatar} size="large" className="size-20 text-3xl" />
        <div className="min-w-0 space-y-0.5">
          <p className="text-lg font-bold tracking-tight">{selectedLabel}</p>
          <p className="text-muted-foreground text-sm">Optional. You can change this later in You.</p>
        </div>
      </div>

      <div role="status" aria-live="polite" className="sr-only">
        {notice}
      </div>

      <div role="group" aria-label="Character avatars" className="grid grid-cols-4 gap-x-2 gap-y-3">
        {AVATAR_CHARACTERS.map((char) => {
          const active = optimisticAvatar === char.id
          return (
            <button
              key={char.id}
              type="button"
              aria-pressed={active}
              aria-label={char.name}
              disabled={pending}
              onClick={() => pick(char.id)}
              className="focus-visible:ring-ring flex min-h-11 flex-col items-center gap-1.5 rounded-xl py-1 focus-visible:ring-2 focus-visible:outline-none disabled:opacity-70"
            >
              <span
                className={cn(
                  "relative inline-flex rounded-full transition-transform active:scale-95 motion-reduce:transition-none",
                  active && "ring-foreground ring-offset-background ring-3 ring-offset-2"
                )}
              >
                <Avatar name="" avatar={char.id} size="medium" className="size-14 max-[350px]:size-12" />
                {active ? (
                  <span
                    aria-hidden="true"
                    className="bg-foreground text-background ring-background absolute -right-0.5 -bottom-0.5 grid size-5 place-items-center rounded-full ring-2"
                  >
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                ) : null}
              </span>
              <span className={cn("text-center text-xs leading-tight", active ? "text-foreground font-semibold" : "text-muted-foreground font-medium")}>
                {char.name}
              </span>
            </button>
          )
        })}
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-2 pt-1">
        <AvatarPicker
          name={name}
          choices={choices}
          squads={squads}
          triggerLabel="More avatars or upload"
          triggerClassName="w-full"
        />
        <Button type="button" className="w-full" onClick={goToSquad} disabled={pending}>
          Continue
        </Button>
        <Button type="button" variant="ghost" className="w-full" onClick={goToSquad} disabled={pending}>
          Skip for now
        </Button>
      </div>
    </div>
  )
}
