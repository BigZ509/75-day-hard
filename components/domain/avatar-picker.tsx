"use client"

import { Check, ImageUp, X } from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { Avatar } from "@/components/domain/avatar"
import { AvatarCrop } from "@/components/domain/avatar-crop"
import { AvatarProblem } from "@/components/domain/avatar-problem"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer"
import { chooseAvatar } from "@/features/avatars/actions"
import type { AvatarChoices } from "@/features/avatars/queries"
import { uploadAvatar } from "@/features/avatars/upload"
import { AVATAR_CHARACTERS, AVATAR_ERRORS, AVATAR_THINGS } from "@/lib/avatars"
import { cn } from "@/lib/utils"

interface AvatarPickerProps {
  /** The member's name, for their initial. Empty while they haven't chosen one. */
  name: string
  choices: AvatarChoices
  /** The member's squads, to name each squad's own pictures */
  squads: { id: string; name: string }[]
  triggerLabel?: string
  triggerClassName?: string
}

/**
 * "Change avatar" and its sheet: one tap chooses, one tap saves. An uploaded picture is fitted first and then saved at
 * once. Nothing changes until the server has answered; a failure keeps the current avatar and says so.
 */
export function AvatarPicker({ name, choices, squads, triggerLabel = "Change avatar", triggerClassName }: AvatarPickerProps) {
  const router = useRouter()
  const { current, squadPictures } = choices
  const [open, setOpen] = React.useState(false)
  const [selected, setSelected] = React.useState(current.avatar)
  const [url, setUrl] = React.useState<string | null>(null)
  const [error, setError] = React.useState("")
  const [saved, setSaved] = React.useState(false)
  const [pending, startTransition] = React.useTransition()
  const fileInput = React.useRef<HTMLInputElement>(null)
  const uploadButton = React.useRef<HTMLButtonElement>(null)

  const sections: { title: string; note?: string; options: { id: string; name: string }[] }[] = [
    ...squads.map((squad) => ({ title: squads.length === 1 ? "Your squad's set" : `${squad.name}'s set`, note: "Only this squad sees these", options: squadPictures[squad.id] ?? [] })),
    { title: "Characters", options: [...AVATAR_CHARACTERS] },
    { title: "Things", options: [...AVATAR_THINGS] },
  ].filter(({ options }) => options.length > 0)
  const selectedName =
    selected === null ? "Your initial" : current.uploaded && selected === current.avatar ? "Your picture" : (sections.flatMap((s) => s.options).find((o) => o.id === selected)?.name ?? "Your initial")

  function leavePicture(message = "") {
    if (url) URL.revokeObjectURL(url)
    setUrl(null)
    setError(message)
    requestAnimationFrame(() => uploadButton.current?.focus())
  }
  function onOpenChange(next: boolean) {
    if (pending) return
    if (url) URL.revokeObjectURL(url)
    setUrl(null)
    setError("")
    if (next) {
      setSelected(current.avatar)
      setSaved(false)
    }
    setOpen(next)
  }
  function finish(message: string | null) {
    if (message) return setError(message)
    if (url) URL.revokeObjectURL(url)
    setUrl(null)
    setError("")
    setOpen(false)
    setSaved(true)
  }
  function save() {
    if (selected === current.avatar) return onOpenChange(false)
    setError("")
    startTransition(async () => {
      const result = await chooseAvatar(selected).catch(() => ({ ok: false as const, error: "failed" as const }))
      finish(result.ok ? null : AVATAR_ERRORS[result.error])
    })
  }
  function upload(file: File) {
    setError("")
    startTransition(async () => {
      const result = await uploadAvatar(file)
      finish(result.ok ? null : result.message)
      if (result.ok) router.refresh()
    })
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange} dismissible={!pending}>
      <DrawerTrigger asChild>
        <Button type="button" variant="outline" className={cn("h-11", triggerClassName)}>
          {triggerLabel}
        </Button>
      </DrawerTrigger>
      <span role="status" className="sr-only">
        {saved ? "Avatar saved." : ""}
      </span>
      <DrawerContent className="data-[vaul-drawer-direction=bottom]:max-h-[92dvh]">
        <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col">
          <div className="flex items-center justify-between gap-2 px-4 pt-2 pb-2">
            <DrawerTitle>{url ? "Fit your picture" : "Choose your avatar"}</DrawerTitle>
            <DrawerClose asChild>
              <Button type="button" variant="secondary" size="icon" aria-label="Close" disabled={pending}>
                <X aria-hidden="true" />
              </Button>
            </DrawerClose>
          </div>

          {url ? (
            <>
              <DrawerDescription className="sr-only">Move and zoom the picture until it fits the round frame.</DrawerDescription>
              <AvatarCrop
                url={url}
                confirmLabel="Use this picture"
                pendingLabel="Saving…"
                pending={pending}
                error={error}
                onCrop={upload}
                onUnreadable={() => leavePicture(AVATAR_ERRORS.not_an_image)}
                onBack={() => leavePicture()}
              />
            </>
          ) : (
            <>
              <div className="flex items-center gap-4 border-b px-4 pb-4">
                <Avatar name={name} avatar={selected} size="large" />
                <div className="min-w-0">
                  {name ? <p className="font-semibold wrap-anywhere">{name}</p> : null}
                  <DrawerDescription>
                    {selectedName}. Only your squad sees this, next to your name.
                    {current.uploaded && selected !== current.avatar ? " Your uploaded picture will be deleted." : ""}
                  </DrawerDescription>
                </div>
              </div>

              <div role="radiogroup" aria-label="Avatars" className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
                <div className="space-y-3">
                  {/* The button is the control; the input only opens the phone's own picker. */}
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
                      setError("")
                      setUrl(URL.createObjectURL(file))
                    }}
                  />
                  <Button ref={uploadButton} type="button" variant="outline" className="h-11 w-full" disabled={pending} onClick={() => fileInput.current?.click()}>
                    <ImageUp aria-hidden="true" />
                    Upload a picture
                  </Button>
                  {current.uploaded ? (
                    <WideOption label="Your picture" checked={selected === current.avatar} disabled={pending} onChoose={() => setSelected(current.avatar)}>
                      <Avatar name={name} avatar={current.avatar} />
                    </WideOption>
                  ) : null}
                </div>

                {sections.map(({ title, note, options }) => (
                  <section key={title} aria-label={title} className="space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <h3 className="text-lg font-semibold wrap-anywhere">{title}</h3>
                      {note ? <p className="text-muted-foreground text-sm">{note}</p> : null}
                    </div>
                    {/* Four equal columns: a long name wraps inside its own, so it never pushes the others aside. */}
                    <div className="grid grid-cols-4 gap-x-1 gap-y-4">
                      {options.map((option) => (
                        <label key={option.id} className="group relative flex min-w-0 cursor-pointer flex-col items-center gap-2 rounded-lg text-center">
                          {/* The radio covers picture and name. Its label is the full name, also when the text below is cut. */}
                          <input
                            type="radio"
                            name="avatar"
                            aria-label={option.name}
                            checked={selected === option.id}
                            disabled={pending}
                            onChange={() => setSelected(option.id)}
                            className="absolute inset-0 z-10 size-full cursor-pointer appearance-none rounded-lg opacity-0"
                          />
                          <span className="group-has-[:checked]:outline-primary group-has-[:focus-visible]:ring-ring group-has-[:focus-visible]:ring-offset-background relative flex w-[calc(100%-0.5rem)] rounded-full group-has-[:checked]:outline-[3px] group-has-[:checked]:outline-offset-2 group-has-[:focus-visible]:ring-[3px] group-has-[:focus-visible]:ring-offset-[7px]">
                            <Avatar name={option.name} avatar={option.id} className="aspect-square h-auto w-full" />
                            {selected === option.id ? <Tick className="absolute -right-1 -bottom-1" /> : null}
                          </span>
                          <span className="group-has-[:checked]:text-foreground text-muted-foreground line-clamp-2 w-full text-sm leading-tight font-medium wrap-anywhere">{option.name}</span>
                        </label>
                      ))}
                    </div>
                  </section>
                ))}

                <WideOption label="Use my initial" checked={selected === null} disabled={pending} onChoose={() => setSelected(null)}>
                  <Avatar name={name} />
                </WideOption>
              </div>

              <div className="space-y-2 border-t px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                {error ? (
                  <AvatarProblem>{error}</AvatarProblem>
                ) : null}
                <Button type="button" className="h-11 w-full" disabled={pending} onClick={save}>
                  {pending ? "Saving…" : "Save"}
                </Button>
              </div>
            </>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  )
}

function Tick({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("bg-primary text-primary-foreground border-background flex size-5 items-center justify-center rounded-full border-2", className)}>
      <Check className="size-3" strokeWidth={3} />
    </span>
  )
}

function WideOption({ label, checked, disabled, onChoose, children }: { label: string; checked: boolean; disabled: boolean; onChoose: () => void; children: React.ReactNode }) {
  return (
    <label className="has-[:checked]:border-primary has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-background relative flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-offset-2">
      <input type="radio" name="avatar" checked={checked} disabled={disabled} onChange={onChoose} className="absolute inset-0 size-full cursor-pointer appearance-none rounded-lg opacity-0" />
      {children}
      <span className="flex-1 font-medium">{label}</span>
      {checked ? <Tick /> : null}
    </label>
  )
}
