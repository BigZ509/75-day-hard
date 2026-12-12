import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// Integration tests against the local Supabase stack (`npm run db:start` first). Kept apart from `npm test`,
// which must stay fast and runnable without Docker.
export default defineConfig({
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
})
