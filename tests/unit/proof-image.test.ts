import { readFileSync } from "node:fs"

import sharp from "sharp"
import { describe, expect, it } from "vitest"

import { InvalidImageError, MAX_DIMENSION, MAX_UPLOAD_BYTES, processProofImage } from "@/lib/proof/process"

/** Photo proof processing (D-028): only real images pass, and nothing identifying (EXIF/GPS) survives. */
const withExif = readFileSync("tests/fixtures/workout-with-exif.jpg")

describe("processProofImage", () => {
  it("re-encodes a real photo as JPEG and strips all metadata, including location fields", async () => {
    expect((await sharp(withExif).metadata()).exif).toBeDefined() // the fixture really carries EXIF
    const out = await processProofImage(withExif)
    const meta = await sharp(out).metadata()
    expect(meta.format).toBe("jpeg")
    expect(meta.exif).toBeUndefined()
    expect(meta.icc).toBeUndefined()
    expect(out.includes(Buffer.from("TestCam"))).toBe(false)
    expect(out.includes(Buffer.from("GPS 40.7128N"))).toBe(false)
  })

  it("accepts PNG and WebP too, and limits the size to 2048px", async () => {
    const big = await sharp({ create: { width: 5000, height: 1000, channels: 3, background: "#888" } }).png().toBuffer()
    const meta = await sharp(await processProofImage(big)).metadata()
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", MAX_DIMENSION, 410])
    const webp = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#123" } }).webp().toBuffer()
    expect((await sharp(await processProofImage(webp)).metadata()).format).toBe("jpeg")
  })

  it("refuses anything that isn't a decodable image, whatever its name", async () => {
    await expect(processProofImage(readFileSync("tests/fixtures/not-an-image.jpg"))).rejects.toBeInstanceOf(InvalidImageError)
    await expect(processProofImage(Buffer.alloc(0))).rejects.toBeInstanceOf(InvalidImageError)
    const gif = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#000" } }).gif().toBuffer()
    await expect(processProofImage(gif)).rejects.toThrow("format")
  })

  it("refuses decompression bombs: a small file that decodes to more than 50 million pixels (review R6)", async () => {
    const bomb = await sharp({ create: { width: 7500, height: 7500, channels: 3, background: "#fff" } }).png({ compressionLevel: 9 }).toBuffer()
    expect(bomb.byteLength).toBeLessThan(MAX_UPLOAD_BYTES) // passes the byte limit; only the pixel limit can stop it
    await expect(processProofImage(bomb)).rejects.toBeInstanceOf(InvalidImageError)
  })

  it("refuses files over the size limit before decoding them", async () => {
    await expect(processProofImage(Buffer.alloc(MAX_UPLOAD_BYTES + 1))).rejects.toThrow("size")
  })
})
