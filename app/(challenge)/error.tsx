"use client"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

/**
 * Any app tab that couldn't load its data shows this, never an empty or "not set up" screen (final review R1).
 * `retry` asks the server again; Next's older `reset` only redraws the failed answer.
 */
export default function AppError({ retry }: { retry: () => void }) {
  return (
    <div className="space-y-4">
      <h1 className="flex min-h-11 items-center text-xl font-bold tracking-tight">locked75</h1>
      <Alert variant="destructive">
        <AlertDescription>Couldn&apos;t load this screen. Nothing you saved is lost.</AlertDescription>
      </Alert>
      <Button className="w-full" onClick={retry}>
        Try again
      </Button>
    </div>
  )
}
