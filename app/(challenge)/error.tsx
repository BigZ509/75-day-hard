"use client"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

/** Any app tab that couldn't load its data shows this, never an empty or "not set up" screen (final review R1). */
export default function AppError({ reset }: { reset: () => void }) {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">locked75</h1>
      <Alert variant="destructive">
        <AlertDescription>Couldn&apos;t load this screen. Nothing you saved is lost.</AlertDescription>
      </Alert>
      <Button className="h-11 w-full" onClick={reset}>
        Try again
      </Button>
    </div>
  )
}
