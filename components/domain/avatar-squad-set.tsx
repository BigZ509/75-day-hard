"use client"

import { ImagePlus, Pencil, Trash2, X } from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { Avatar } from "@/components/domain/avatar"
import { AvatarCrop } from "@/components/domain/avatar-crop"
import { AvatarProblem } from "@/components/domain/avatar-problem"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { removePicture, renameSquadPicture, type AvatarResult } from "@/features/avatars/actions"
import type { SquadPicture } from "@/features/avatars/queries"
import { uploadAvatar } from "@/features/avatars/upload"
import { AVATAR_ERRORS, isPictureName, normalizePictureName, PICTURE_NAME_MAX } from "@/lib/avatars"

/** For squad admins: the pictures every member of this squad can choose from. Add, name and remove them (criterion 18). */
export function AvatarSquadSet({ squad, pictures, triggerClassName }: { squad: { id: string; name: string }; pictures: SquadPicture[]; triggerClassName?: string }) {
  const router = useRouter()
  const [open, setOpen] = React.useState(false)
  const [url, setUrl] = React.useState<string | null>(null)
  const [name, setName] = React.useState("")
  const [editing, setEditing] = React.useState<{ id: string; mode: "rename" | "remove" } | null>(null)
  const [error, setError] = React.useState("")
  const [pending, startTransition] = React.useTransition()
  const fileInput = React.useRef<HTMLInputElement>(null)
  const nameId = React.useId()

  function reset(message = "") {
    if (url) URL.revokeObjectURL(url)
    setUrl(null)
    setEditing(null)
    setName("")
    setError(message)
  }
  function onOpenChange(next: boolean) {
    if (pending) return
    reset()
    setOpen(next)
  }
  function run(command: () => Promise<AvatarResult>) {
    setError("")
    startTransition(async () => {
      const result = await command().catch(() => ({ ok: false as const, error: "failed" as const }))
      if (result.ok) reset()
      else setError(AVATAR_ERRORS[result.error])
    })
  }
  function add(file: File) {
    const tidy = normalizePictureName(name)
    if (!isPictureName(tidy)) return setError(AVATAR_ERRORS.invalid_name)
    setError("")
    startTransition(async () => {
      const result = await uploadAvatar(file, { id: squad.id, name: tidy })
      if (!result.ok) return setError(result.message)
      reset()
      router.refresh()
    })
  }
  const nameField = (
    <div className="space-y-2">
      <Label htmlFor={nameId}>Name</Label>
      <Input id={nameId} value={name} maxLength={PICTURE_NAME_MAX} autoComplete="off" disabled={pending} onChange={(event) => setName(event.target.value)} className="h-11 text-base" />
    </div>
  )
  const alert = error ? (
    <AvatarProblem>{error}</AvatarProblem>
  ) : null

  return (
    <Drawer open={open} onOpenChange={onOpenChange} dismissible={!pending}>
      <DrawerTrigger asChild>
        <Button type="button" variant="outline" className={triggerClassName ?? "h-11 w-full"}>
          Squad pictures
        </Button>
      </DrawerTrigger>
      <DrawerContent className="data-[vaul-drawer-direction=bottom]:max-h-[92dvh]">
        <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col">
          <div className="flex items-center justify-between gap-2 px-4 pt-2">
            <DrawerTitle>{url ? "Fit the picture" : "Squad pictures"}</DrawerTitle>
            <DrawerClose asChild>
              <Button type="button" variant="secondary" size="icon" aria-label="Close" disabled={pending}>
                <X aria-hidden="true" />
              </Button>
            </DrawerClose>
          </div>
          <DrawerDescription className="px-4 pb-4 wrap-anywhere">Everyone in {squad.name} can choose these as their avatar. Nobody else can see them.</DrawerDescription>

          {url ? (
            <AvatarCrop
              url={url}
              confirmLabel="Add to squad"
              pendingLabel="Adding…"
              pending={pending}
              error={error}
              onCrop={add}
              onUnreadable={() => reset(AVATAR_ERRORS.not_an_image)}
              onBack={() => reset()}
            >
              {nameField}
            </AvatarCrop>
          ) : (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              {pictures.length === 0 ? <p className="text-muted-foreground text-sm">No pictures yet.</p> : null}
              <ul aria-label={`${squad.name} pictures`} className="divide-border divide-y">
                {pictures.map((picture) => {
                  const mode = editing?.id === picture.id ? editing.mode : null
                  return (
                    <li key={picture.id} className="space-y-3 py-2">
                      <div className="flex min-h-11 items-center gap-3">
                        <Avatar name={picture.name} avatar={picture.id} />
                        <span className="min-w-0 flex-1 font-medium wrap-anywhere">{picture.name}</span>
                        {(["rename", "remove"] as const).map((next) => (
                          <Button
                            key={next}
                            type="button"
                            variant="ghost"
                            className="size-11"
                            aria-label={`${next === "rename" ? "Rename" : "Remove"} ${picture.name}`}
                            aria-expanded={mode === next}
                            disabled={pending}
                            onClick={() => {
                              setError("")
                              setName(picture.name)
                              setEditing(mode === next ? null : { id: picture.id, mode: next })
                            }}
                          >
                            {next === "rename" ? <Pencil aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                          </Button>
                        ))}
                      </div>
                      {mode === "rename" ? (
                        <form
                          className="space-y-3"
                          onSubmit={(event) => {
                            event.preventDefault()
                            run(() => renameSquadPicture(picture.id, name))
                          }}
                        >
                          {nameField}
                          {alert}
                          <Button type="submit" className="h-11 w-full" disabled={pending}>
                            {pending ? "Saving…" : "Save name"}
                          </Button>
                        </form>
                      ) : null}
                      {mode === "remove" ? (
                        <div className="space-y-3">
                          <p className="text-sm">It is deleted, and anyone using it goes back to their initial.</p>
                          {alert}
                          <Button type="button" className="h-11 w-full" disabled={pending} onClick={() => run(() => removePicture(picture.id))}>
                            {pending ? "Removing…" : `Remove ${picture.name}`}
                          </Button>
                        </div>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
              {editing ? null : alert}
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                hidden
                aria-label="Picture file"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ""
                  if (!file) return
                  reset()
                  setUrl(URL.createObjectURL(file))
                }}
              />
              <Button type="button" className="h-11 w-full" disabled={pending} onClick={() => fileInput.current?.click()}>
                <ImagePlus aria-hidden="true" />
                Add a picture
              </Button>
            </div>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  )
}
