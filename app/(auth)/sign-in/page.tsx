import { SignInForm } from "@/components/domain/sign-in-form"
import { safeNext } from "@/lib/auth/redirect"

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams
  return (
    <div className="space-y-10">
      <p className="text-muted-foreground">A private 75-day challenge for your squad.</p>
      <SignInForm next={safeNext(next)} />
    </div>
  )
}
