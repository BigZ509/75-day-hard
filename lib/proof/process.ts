import sharp from "sharp"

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
