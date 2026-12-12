"use client"

import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { signInStep, type SignInState } from "@/features/auth/actions"

/** Two steps in one card: email, then the 6-digit code (one field so phones can autofill it, D-019). */
export function SignInForm({ next }: { next: string }) {
  const initial: SignInState = { step: "email", email: "", next }
  const [state, action, pending] = React.useActionState(signInStep, initial)
  const onEmailStep = state.step === "email"
  const errorId = state.error ? "sign-in-error" : undefined

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {/* CardTitle is a plain div; the heading inside gives the screen its title for screen readers. */}
          <h1 className="text-xl">{onEmailStep ? "Sign in" : "Check your email"}</h1>
        </CardTitle>
        <CardDescription>
          {onEmailStep ? (
            "We'll email you a 6-digit code. No password needed."
          ) : (
            <>
              We sent a code to <span className="text-foreground font-medium break-all">{state.email}</span>.
            </>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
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
                className="h-11 text-base"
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
                className="h-11 text-base tracking-[0.3em]"
              />
            </div>
          )}

          {state.error ? (
            <Alert variant="destructive" id={errorId}>
              <AlertDescription>{state.error}</AlertDescription>
            </Alert>
          ) : null}
          {state.notice ? (
            <p role="status" className="text-muted-foreground text-sm">
              {state.notice}
            </p>
          ) : null}

          {/* The first submit button is the default for the Enter key. */}
          <Button type="submit" name="intent" value={onEmailStep ? "send" : "verify"} className="h-11 w-full" disabled={pending}>
            {pending ? "One moment…" : onEmailStep ? "Email me a code" : "Sign in"}
          </Button>
          {onEmailStep ? null : (
            <div className="flex flex-wrap justify-between gap-2">
              <Button type="submit" name="intent" value="resend" variant="ghost" className="min-h-11" disabled={pending}>
                Send a new code
              </Button>
              <Button type="submit" name="intent" value="change-email" variant="ghost" className="min-h-11" disabled={pending}>
                Use a different email
              </Button>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  )
}
