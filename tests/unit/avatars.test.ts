import { readdirSync, readFileSync, statSync } from "node:fs"

import { describe, expect, it } from "vitest"

import { AVATAR_CHARACTERS, AVATAR_THINGS, avatarError, isPictureName, normalizePictureName, resolveAvatar } from "@/lib/avatars"
import { centered, clampCrop, cropSide, dragBy, MAX_ZOOM, placement, zoomTo } from "@/lib/avatars-crop"

const ART = "components/domain/avatar-art"
const PICTURE = "0b8f1c1e-52a5-4c0e-9d5e-0a4f9a2f7c11"

describe("the built-in set", () => {
  const all = [...AVATAR_CHARACTERS, ...AVATAR_THINGS]

  it("has 12 characters and 20 things, each with its own id, name and file", () => {
    expect([AVATAR_CHARACTERS.length, AVATAR_THINGS.length]).toEqual([12, 20])
    expect([new Set(all.map((a) => a.id)).size, new Set(all.map((a) => a.name)).size]).toEqual([32, 32])
    for (const { id } of all) expect(id).toMatch(/^[a-z0-9-]{1,32}$/) // the database's format
    expect(readdirSync(ART).sort()).toEqual(all.map(({ id }) => `${id}.svg`).sort())
  })

  it("is small, and asks the network for nothing", () => {
    for (const [set, limit] of [[AVATAR_CHARACTERS, 12 * 1024], [AVATAR_THINGS, 4 * 1024]] as const) {
      for (const { id } of set) {
        expect(statSync(`${ART}/${id}.svg`).size, id).toBeLessThanOrEqual(limit)
        const svg = readFileSync(`${ART}/${id}.svg`, "utf8").replace('xmlns="http://www.w3.org/2000/svg"', "")
        expect(svg, id).not.toMatch(/<script|<image|<text|<foreignObject|href|https?:|url\((?!#)| on\w+=/i)
      }
    }
  })
})

describe("resolveAvatar", () => {
  it("knows built-in ids and pictures, and falls back to the initial for everything else", () => {
    expect(resolveAvatar("side-eye")).toEqual({ builtIn: { id: "side-eye", name: "Side Eye" } })
    expect(resolveAvatar(PICTURE)).toEqual({ picture: PICTURE })
    for (const value of [null, undefined, "", "retired-one", "constructor", "../x", `${PICTURE}&x=1`, PICTURE.toUpperCase()]) expect(resolveAvatar(value), String(value)).toBeNull()
  })
})

describe("names and errors", () => {
  it("tidies a picture's name and counts characters like the database", () => {
    expect(normalizePictureName("  Gold \n disc ")).toBe("Gold disc")
    expect([isPictureName(""), isPictureName("😀".repeat(40)), isPictureName("x".repeat(41))]).toEqual([false, true, false])
  })
  it("never shows an error the app doesn't know", () => {
    expect([avatarError("rate_limited"), avatarError("toString"), avatarError("deadlock detected"), avatarError(undefined)]).toEqual(["rate_limited", "failed", "failed", "failed"])
  })
})

describe("the crop", () => {
  const wide = { width: 3000, height: 1000 }

  it("starts in the middle with the largest square", () => {
    const crop = centered(wide)
    expect([crop, cropSide(wide, crop.zoom)]).toEqual([{ zoom: 1, x: 1500, y: 500 }, 1000])
    expect(placement(wide, crop, 256)).toEqual({ width: 768, height: 256, left: -256, top: -0 })
  })

  it("follows the finger and stops at the edges, so the frame is always full", () => {
    expect(dragBy(wide, centered(wide), 0.5, 0.5)).toEqual({ zoom: 1, x: 1000, y: 500 }) // no room to move down
    expect(dragBy(wide, centered(wide), 9, -9)).toEqual({ zoom: 1, x: 500, y: 500 })
    const zoomed = zoomTo(wide, centered(wide), 2)
    expect(dragBy(wide, zoomed, 0, 9)).toEqual({ zoom: 2, x: 1500, y: 250 })
    for (const size of [wide, { width: 40, height: 900 }, { width: 7, height: 7 }]) {
      for (const zoom of [1, 1.7, 4]) {
        for (const [right, down] of [[9, 9], [-9, -9], [0.3, -0.2]]) {
          const at = placement(size, dragBy(size, zoomTo(size, centered(size), zoom), right, down), 100)
          expect(Math.max(at.left, at.top)).toBeLessThanOrEqual(1e-6)
          expect(Math.min(at.left + at.width, at.top + at.height)).toBeGreaterThanOrEqual(100 - 1e-6)
        }
      }
    }
  })

  it("keeps zoom within its limits and pulls the picture back in when zooming out at an edge", () => {
    expect([zoomTo(wide, centered(wide), 99).zoom, zoomTo(wide, centered(wide), 0).zoom]).toEqual([MAX_ZOOM, 1])
    expect(zoomTo(wide, { zoom: 4, x: 125, y: 125 }, 1)).toEqual({ zoom: 1, x: 500, y: 500 })
    expect(clampCrop(wide, { zoom: 1, x: -5, y: 9999 })).toEqual({ zoom: 1, x: 500, y: 500 })
  })
})
