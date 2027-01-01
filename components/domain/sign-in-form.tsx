"use client"

import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { signInStep, type SignInState } from "@/features/auth/actions"

/** Two steps in one form: email, then the 6-digit code (one field so phones can autofill it, D-019). */
export function SignInForm({ next }: { next: string }) {
  const initial: SignInState = { step: "email", email: "", next }
  const [state, action, pending] = React.useActionState(signInStep, initial)
  const onEmailStep = state.step === "email"
  const errorId = state.error ? "sign-in-error" : undefined

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[2.375rem] leading-none font-bold tracking-[-0.035em]">{onEmailStep ? "Sign in" : "Check your email"}</h1>
        <p className="mt-3">
          {onEmailStep ? (
            "We'll email you a 6-digit code. No password needed."
          ) : (
            <>
              We sent a code to <span className="font-semibold wrap-anywhere">{state.email}</span>.
            </>
          )}
        </p>
      </div>
      <form action={action} className="space-y-4" noValidate>
        <input type="hidden" name="next" value={state.next} />
        {onEmailStep ? (
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              defaultValue={state.email}
              aria-invalid={Boolean(state.error)}
              aria-describedby={errorId}
            />
          </div>
        ) : (
          <div className="space-y-2">
            <input type="hidden" name="email" value={state.email} />
            <Label htmlFor="code">6-digit code</Label>
            <Input
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={7}
              required
              autoFocus
              aria-invalid={Boolean(state.error)}
              aria-describedby={errorId}
              className="h-14 text-2xl font-semibold tracking-[0.3em] tabular-nums"
            />
          </div>
        )}

        {state.error ? (
          <Alert variant="destructive" id={errorId}>
            <AlertDescription>{state.error}</AlertDescription>
          </Alert>
        ) : null}
        {state.notice ? (
          <p role="status" className="text-sm font-medium">
            {state.notice}
          </p>
        ) : null}

        {/* The first submit button is the default for the Enter key. */}
        <Button type="submit" name="intent" value={onEmailStep ? "send" : "verify"} className="w-full" disabled={pending}>
          {pending ? "One moment…" : onEmailStep ? "Email me a code" : "Sign in"}
        </Button>
        {onEmailStep ? null : (
          <div className="-mx-3 flex flex-wrap justify-between gap-x-2">
            {/* -mx-3 cancels the buttons' own padding, so their text lines up with the field above (D12). */}
            <Button type="submit" name="intent" value="resend" variant="ghost" size="sm" className="px-3" disabled={pending}>
              Send a new code
            </Button>
            <Button type="submit" name="intent" value="change-email" variant="ghost" size="sm" className="px-3" disabled={pending}>
              Use a different email
            </Button>
          </div>
        )}
      </form>
    </div>
  )
}
