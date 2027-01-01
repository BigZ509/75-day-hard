"use client"

import * as React from "react"

import { Avatar } from "@/components/domain/avatar"
import { AvatarProblem } from "@/components/domain/avatar-problem"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer"
import { removePicture } from "@/features/avatars/actions"
import { AVATAR_ERRORS } from "@/lib/avatars"

/** For squad admins, beside a member whose avatar is their own upload: removes that picture after a second tap. */
export function AvatarRemove({ name, pictureId }: { name: string; pictureId: string }) {
  const [open, setOpen] = React.useState(false)
  const [error, setError] = React.useState("")
  const [pending, startTransition] = React.useTransition()
  function onOpenChange(next: boolean) {
    if (pending) return
    setError("")
    setOpen(next)
  }
  function remove() {
    setError("")
    startTransition(async () => {
      const result = await removePicture(pictureId).catch(() => ({ ok: false as const, error: "failed" as const }))
      if (result.ok) setOpen(false)
      else setError(AVATAR_ERRORS[result.error])
    })
  }
  return (
    <Drawer open={open} onOpenChange={onOpenChange} dismissible={!pending}>
      <DrawerTrigger asChild>
        <Button type="button" variant="ghost" className="text-muted-foreground h-11 shrink-0 px-3" aria-label={`Remove ${name}'s picture`}>
          Remove picture
        </Button>
      </DrawerTrigger>
      <DrawerContent>
        <div className="mx-auto w-full max-w-md space-y-4 overflow-y-auto px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="flex items-center gap-4">
            <Avatar name={name} avatar={pictureId} size="large" />
            <div className="min-w-0 space-y-1">
              <DrawerTitle className="wrap-anywhere">Remove {name}&apos;s picture?</DrawerTitle>
              <DrawerDescription>It is deleted, and their initial shows again. They are told that a squad admin removed it.</DrawerDescription>
            </div>
          </div>
          {error ? (
            <AvatarProblem>{error}</AvatarProblem>
          ) : null}
          <div className="flex gap-2">
            <DrawerClose asChild>
              <Button type="button" variant="outline" className="h-11 flex-1" disabled={pending}>
                Keep it
              </Button>
            </DrawerClose>
            <Button type="button" className="h-11 flex-1" disabled={pending} onClick={remove}>
              {pending ? "Removing…" : "Remove"}
            </Button>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
