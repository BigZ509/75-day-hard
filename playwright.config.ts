import { defineConfig } from "@playwright/test"

/**
 * Phone-size checks against the production build. These are emulated viewports in Chromium, not physical
 * devices; real-device evidence is T10's job (docs/product/docs/TEST_PLAN.md).
 */
const widths = [360, 390, 430] as const
const schemes = ["light", "dark"] as const
const PORT = 3100

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  projects: widths.flatMap((width) =>
    schemes.map((colorScheme) => ({
      name: `${width}-${colorScheme}`,
      use: {
        browserName: "chromium" as const,
        viewport: { width, height: 844 },
        colorScheme,
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    }))
  ),
  webServer: {
    command: `npm run build && npx next start -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/today`,
    timeout: 300_000,
    reuseExistingServer: false,
  },
})
