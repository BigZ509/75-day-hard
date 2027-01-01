import sharp from "sharp"

import { InvalidImageError, processProofImage } from "@/lib/proof/process"

export const AVATAR_SIZE = 512

/**
 * Turns an upload into the picture we keep. The proof pipeline does the checking (a real JPEG, PNG or WebP, limited in
 * size and pixels) and drops all metadata; then it becomes a 512px square. The browser already sends a square: anything
 * else is cropped around its middle.
 */
export async function processAvatarImage(input: Buffer): Promise<Buffer> {
  const checked = await processProofImage(input)
  try {
    return await sharp(checked).resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover" }).jpeg({ quality: 88, mozjpeg: true }).toBuffer()
  } catch {
    throw new InvalidImageError("not_an_image")
  }
}
