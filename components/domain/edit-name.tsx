"use client"

import { X } from "lucide-react"

import { NameForm } from "@/components/domain/name-form"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer"

/** Your name, changed in a sheet so You opens with who you are, not with a form (D6). */
export function EditName({ initial }: { initial: string }) {
  return (
    <Drawer>
      <DrawerTrigger asChild>
        <Button type="button" variant="secondary">
          Edit name
        </Button>
      </DrawerTrigger>
      <DrawerContent>
        <div className="overflow-y-auto px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div className="space-y-1 pt-2">
              <DrawerTitle>Edit name</DrawerTitle>
              <DrawerDescription>The name on your squad&apos;s feed and rankings.</DrawerDescription>
            </div>
            <DrawerClose asChild>
              <Button type="button" variant="secondary" size="icon" aria-label="Close">
                <X aria-hidden="true" />
              </Button>
            </DrawerClose>
          </div>
          <NameForm initial={initial} />
        </div>
      </DrawerContent>
    </Drawer>
  )
}
