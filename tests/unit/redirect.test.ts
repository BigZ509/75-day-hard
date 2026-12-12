import { describe, it } from "vitest"

// Owner exercise (handoffs/T-102/02-exercise.claude.md): test cases for safeNext, the open-redirect guard in
// lib/auth/redirect.ts. The browser test "sign-in never sends people to another site" covers it end to end meanwhile.
describe("safeNext", () => {
  it.todo("keeps same-site paths, including query and hash")
  it.todo("falls back for other sites: absolute URLs, //host, /\\host and other schemes")
  it.todo("falls back for empty or missing values")
})
