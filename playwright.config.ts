import { defineConfig } from "@playwright/test"

import { localStack } from "./tests/support/local-stack"

/**
 * Phone-size checks against the production build. These are emulated viewports in Chromium, not physical
 * devices; real-device evidence is T10's job (docs/product/docs/TEST_PLAN.md).
 */
const widths = [320, 360, 390, 430] as const
const schemes = ["light", "dark"] as const
const PORT = process.env.LOCKED75_TEST_PORT ?? "3100"
// The app under test talks to the LOCAL Supabase stack (npm run db:start). Only public settings are passed to it.
const stack = localStack()
const SIGNED_IN = "playwright/.auth/member.json"

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  // The local Supabase DB serves all 8 viewport/theme projects. More workers exceed its per-request statement timeout.
  workers: 1,
  forbidOnly: true,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  projects: [
    // Signs in one shared test member through the real email-code flow before the phone projects run.
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    ...widths.flatMap((width) =>
    schemes.map((colorScheme) => ({
      name: `${width}-${colorScheme}`,
      use: {
        browserName: "chromium" as const,
        viewport: { width, height: 844 },
        colorScheme,
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
        storageState: SIGNED_IN,
      },
      dependencies: ["setup"],
      testIgnore: /auth\.setup\.ts/,
    }))
  ),
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/sign-in`,
    timeout: 300_000,
    reuseExistingServer: false,
    // The secret key is server-only: the photo proof route stores checked photos with it (D-028).
    env: { NEXT_PUBLIC_SUPABASE_URL: stack.url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: stack.publicKey, SUPABASE_SECRET_KEY: stack.secretKey, VAPID_PUBLIC_KEY: Buffer.from([4, ...Array.from({ length: 64 }, (_, i) => i + 1)]).toString("base64url") },
  },
})
