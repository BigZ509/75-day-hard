import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

import { afterEach, describe, expect, it, vi } from "vitest"

import { newId } from "@/lib/util/id"

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe("newId (review T-103 stage A, R3)", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("makes valid, unique v4 UUIDs on a plain-http page, where crypto.randomUUID doesn't exist", () => {
    vi.stubGlobal("crypto", { getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) })
    vi.stubGlobal("isSecureContext", false)
    const ids = new Set(Array.from({ length: 200 }, newId))
    expect(ids.size).toBe(200)
    for (const id of ids) expect(id).toMatch(UUID_V4)
  })

  it("no client code calls crypto.randomUUID directly (it throws on plain-http phone pages)", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : /\.tsx?$/.test(n) ? [join(dir, n)] : []))
    const offenders = ["app", "components", "features"].flatMap(walk).filter((f) => readFileSync(f, "utf8").includes("crypto.randomUUID"))
    expect(offenders).toEqual([])
  })
})
