"use client"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

/** Today couldn't load (e.g. a failed read). Shown instead of a page that would look like zero progress (review R4). */
export default function TodayError({ reset }: { reset: () => void }) {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">locked75</h1>
      <Alert variant="destructive">
        <AlertDescription>Couldn&apos;t load today&apos;s progress. Your completed tasks are safe on the server.</AlertDescription>
      </Alert>
      <Button className="h-11 w-full" onClick={reset}>
        Try again
      </Button>
    </div>
  )
}
