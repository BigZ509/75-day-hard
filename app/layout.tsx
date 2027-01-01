import type { Metadata, Viewport } from "next"
import { Familjen_Grotesk } from "next/font/google"

import { Providers } from "@/components/domain/providers"
import "./globals.css"

// Downloaded at build time and served by the app itself: a visitor's browser never asks Google for it.
const familjen = Familjen_Grotesk({ subsets: ["latin", "latin-ext"], display: "swap", variable: "--font-familjen" })

export const metadata: Metadata = {
  title: "LOCKED75",
  description: "A 75-day challenge for a private friend group.",
  icons: {
    icon: [
      { url: "/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "LOCKED75",
    statusBarStyle: "default",
  },
}

// viewport-fit=cover lets the tab bar use env(safe-area-inset-bottom) on iPhones.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f5f6" },
    { media: "(prefers-color-scheme: dark)", color: "#242729" },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: next-themes sets the class on <html> before React hydrates.
    <html lang="en" className={familjen.variable} suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
