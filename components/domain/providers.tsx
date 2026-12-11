"use client"

import { ThemeProvider } from "next-themes"

/** System theme by default with a manual choice (docs/product/docs/DESIGN_SYSTEM.md). Sets `.dark` on <html>. */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </ThemeProvider>
  )
}
