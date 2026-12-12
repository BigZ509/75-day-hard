import { ThemeToggle } from "@/components/domain/theme-toggle"

/** Sign-in and first-run screens: the same narrow phone column as the app, without the tab bar. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 py-4">
      <header className="flex items-center justify-between">
        <span className="text-xl font-semibold tracking-tight">locked75</span>
        <ThemeToggle />
      </header>
      <div className="flex flex-1 flex-col justify-center py-8">{children}</div>
    </main>
  )
}
