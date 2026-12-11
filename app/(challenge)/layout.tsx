import { BottomNav } from "@/components/domain/bottom-nav"

/** Narrow mobile column; bottom padding keeps the last item clear of the fixed tab bar and the home indicator. */
export default function ChallengeLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <main
        className="mx-auto min-h-dvh w-full max-w-md px-4 pt-4"
        style={{ paddingBottom: "calc(5rem + env(safe-area-inset-bottom))" }}
      >
        {children}
      </main>
      <BottomNav />
    </>
  )
}
