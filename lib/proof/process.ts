import sharp from "sharp"

import type { PhotoSize } from "@/lib/proof/url"

/** Limits for photo proof (ARCHITECTURE.md evidence flow: proposed 10MB after processing). */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
export const MAX_INPUT_PIXELS = 50_000_000 // refuses decompression bombs before decoding
export const MAX_DIMENSION = 2048

export class InvalidImageError extends Error {}

/**
 * Checks that the bytes really are a JPEG, PNG or WebP image (by decoding them, not by trusting the name or type),
 * then re-encodes as JPEG: orientation applied, at most 2048px, and NO metadata at all (EXIF, GPS location, device).
 */
export async function processProofImage(input: Buffer): Promise<Buffer> {
  if (input.byteLength === 0 || input.byteLength > MAX_UPLOAD_BYTES) throw new InvalidImageError("size")
  let format: string | undefined
  try {
    const meta = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata()
    format = meta.format
    if (!meta.width || !meta.height) throw new InvalidImageError("dimensions")
  } catch {
    throw new InvalidImageError("not_an_image")
  }
  if (!format || !["jpeg", "png", "webp"].includes(format)) throw new InvalidImageError("format")
  const output = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate() // apply the camera's orientation before the metadata is dropped
    .resize({ width: MAX_DIMENSION, height: MAX_DIMENSION, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true }) // sharp writes no metadata unless asked to
    .toBuffer()
  if (output.byteLength > MAX_UPLOAD_BYTES) throw new InvalidImageError("size")
  return output
}

/** Pictures at least this many times as tall as wide are screenshots; components/domain/proof-image.tsx uses the same rule. */
const TALL = 1.9

/**
 * A smaller copy of a photo processProofImage has already checked. "medium" is the whole picture within 1080 x 1440.
 * "small" is a 320 px square: cropped from the top for a tall screenshot (where the step count sits), and from the
 * center for other photos. Never enlarged, and without metadata.
 */
export async function makePhotoCopy(original: Buffer, size: PhotoSize): Promise<Buffer> {
  const photo = sharp(original, { limitInputPixels: MAX_INPUT_PIXELS })
  if (size === "medium") {
    return photo.resize({ width: 1080, height: 1440, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 76, mozjpeg: true }).toBuffer()
  }
  const { width, height } = await photo.metadata()
  if (!width || !height) throw new InvalidImageError("dimensions")
  const tall = height >= width * TALL
  const side = Math.min(320, width, height)
  return photo
    .resize({ width: side, height: side, fit: "cover", position: tall ? "top" : "centre" })
    .jpeg({ quality: 72, mozjpeg: true })
    .toBuffer()
}
