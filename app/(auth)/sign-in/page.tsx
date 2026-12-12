import { SignInForm } from "@/components/domain/sign-in-form"
import { safeNext } from "@/lib/auth/redirect"

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams
  return <SignInForm next={safeNext(next)} />
}
