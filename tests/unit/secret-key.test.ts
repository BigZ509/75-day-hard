import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/**
 * D-028: the app reads the Supabase secret key in exactly one place (lib/supabase/admin.ts), and only the photo proof
 * route uses that admin client. Anything else referencing them fails this test.
 */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx|mjs)$/.test(name) ? [path] : []
  })
}
const appFiles = [...["app", "components", "features", "lib"].flatMap(files), "proxy.ts"]

describe("secret key confinement (D-028)", () => {
  it("is read only by lib/supabase/admin.ts", () => {
    const readers = appFiles.filter((f) => /SUPABASE_SECRET_KEY|SERVICE_ROLE|sb_secret_/.test(readFileSync(f, "utf8")))
    expect(readers).toEqual(["lib/supabase/admin.ts"])
  })

  it("is used only by the two photo routes (store checked photos, serve photos after an access check)", () => {
    const users = appFiles.filter((f) => f !== "lib/supabase/admin.ts" && readFileSync(f, "utf8").includes("createAdminClient"))
    expect(users.sort()).toEqual(["app/api/photo/route.ts", "app/api/proof/route.ts"])
    for (const f of users) expect(readFileSync(f, "utf8")).not.toMatch(/^["']use client["']/m)
  })

  it("never reaches the browser bundle through a NEXT_PUBLIC_ name", () => {
    for (const f of appFiles) expect(readFileSync(f, "utf8"), f).not.toMatch(/NEXT_PUBLIC_[A-Z_]*SECRET/)
  })
})
