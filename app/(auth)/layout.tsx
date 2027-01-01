
/** Sign-in and first-run screens: the same narrow phone column as the app, without the tab bar. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-4 pb-12">
      <header className="flex min-h-11 items-center">
        <span className="text-xl font-bold tracking-tight">locked75</span>
      </header>
      {/* Near the top, not centered: a phone keyboard would cover a centered form (D12). */}
      <div className="flex flex-col">{children}</div>
    </main>
  )
}
