import sharp from "sharp"
import { describe, expect, it } from "vitest"

import { copyPath, copyTag, isOriginalPath } from "@/lib/proof/copies"
import { makePhotoCopy } from "@/lib/proof/process"

const PATH = "challenge/00000000-0000-4000-8000-000000000001/user/00000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000003.jpg"

/** Red on top, green in the middle, blue at the bottom: shows which part of a picture a crop kept. */
const bands = (width: number, height: number) => {
  const band = (color: string, top: number, part: number) => ({ input: { create: { width, height: Math.round(height * part), channels: 3 as const, background: color } }, left: 0, top: Math.round(height * top) })
  return sharp({ create: { width, height, channels: 3, background: "#0f0" } })
    .composite([band("#f00", 0, 0.2), band("#00f", 0.8, 0.2)])
    .withExif({ IFD0: { Copyright: "secret place" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "41/1 24/1 0/1" } })
    .jpeg()
    .toBuffer()
}
const colorAt = async (image: Buffer, part: number) => {
  const { data, info } = await sharp(image).raw().toBuffer({ resolveWithObject: true })
  const at = (Math.floor((info.height - 1) * part) * info.width + Math.floor(info.width / 2)) * info.channels
  return ["red", "green", "blue"][[data[at], data[at + 1], data[at + 2]].reduce((best, value, i, all) => (value > all[best] ? i : best), 0)]
}

describe("the copies of a photo (T-110)", () => {
  it("lie beside the original, under names the photo route doesn't accept", () => {
    expect(copyPath(PATH, "small")).toBe(PATH.replace(".jpg", ".small-v1.jpg"))
    expect(isOriginalPath(PATH)).toBe(true)
    expect(isOriginalPath(copyPath(PATH, "small"))).toBe(false)
    expect(copyTag(PATH, "small")).not.toBe(copyTag(PATH, "medium"))
    expect(() => copyPath(copyPath(PATH, "small"), "small")).toThrow()
  })

  it("small is a 320 x 320 square from the middle, medium keeps the whole picture within 1080 x 1440", async () => {
    const photo = await bands(1536, 2048)
    const small = await makePhotoCopy(photo, "small")
    expect(await sharp(small).metadata()).toMatchObject({ width: 320, height: 320 })
    expect([await colorAt(small, 0.3), await colorAt(small, 0.7)]).toEqual(["green", "green"])
    // Ratio 1.6 (< 1.9): centered square crops out both the top red and bottom blue bands.
    const centered = await makePhotoCopy(await bands(1000, 1600), "small")
    expect(await sharp(centered).metadata()).toMatchObject({ width: 320, height: 320 })
    expect([await colorAt(centered, 0.1), await colorAt(centered, 0.9)]).toEqual(["green", "green"])
    const medium = await makePhotoCopy(photo, "medium")
    expect(await sharp(medium).metadata()).toMatchObject({ width: 1080, height: 1440 })
    expect([await colorAt(medium, 0.05), await colorAt(medium, 0.95)]).toEqual(["red", "blue"])
    expect(await sharp(await makePhotoCopy(await bands(2048, 1536), "medium")).metadata()).toMatchObject({ width: 1080, height: 810 })
  })

  it("a tall screenshot returns a 320 x 320 crop from the top, where the number is", async () => {
    const small = await makePhotoCopy(await bands(1179, 2556), "small")
    const { width, height } = await sharp(small).metadata()
    expect([width, height]).toEqual([320, 320])
    const long = await makePhotoCopy(await bands(1000, 3000), "small")
    expect(await sharp(long).metadata()).toMatchObject({ width: 320, height: 320 })
    // Top 1000x1000 of 1000x3000 covers rows 0..1000: top 60% red, bottom 40% green. A center crop would be all green.
    expect([await colorAt(long, 0.1), await colorAt(long, 0.9)]).toEqual(["red", "green"])
  })

  it("never enlarges a small photo, and carries no metadata", async () => {
    const photo = await bands(200, 150)
    expect((await sharp(photo).metadata()).exif).toBeDefined()
    for (const size of ["small", "medium"] as const) {
      const meta = await sharp(await makePhotoCopy(photo, size)).metadata()
      expect(meta.width).toBeLessThanOrEqual(200)
      expect([meta.exif, meta.xmp, meta.iptc]).toEqual([undefined, undefined, undefined])
    }
  })
})
