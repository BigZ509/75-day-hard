/**
 * The round crop tool's arithmetic, without a browser. The crop is a square of the picture, in the picture's own pixels:
 * its center and how far it is zoomed in. The frame on screen can have any size.
 */
export interface Picture {
  width: number
  height: number
}
export interface Crop {
  zoom: number
  x: number
  y: number
}

export const MIN_ZOOM = 1
export const MAX_ZOOM = 4

/** The side of the cropped square, in picture pixels. At zoom 1 it is the largest square that fits. */
export const cropSide = (picture: Picture, zoom: number): number => Math.min(picture.width, picture.height) / zoom

export const centered = (picture: Picture): Crop => ({ zoom: MIN_ZOOM, x: picture.width / 2, y: picture.height / 2 })

/** Keeps the square inside the picture, so the round frame never shows an empty edge. */
export function clampCrop(picture: Picture, crop: Crop): Crop {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, crop.zoom))
  const half = cropSide(picture, zoom) / 2
  const within = (value: number, size: number) => Math.min(size - half, Math.max(half, value))
  return { zoom, x: within(crop.x, picture.width), y: within(crop.y, picture.height) }
}

/** Drags the picture by a distance in frame widths (0.1 is a tenth of the frame). It follows the finger, so the crop moves the other way. */
export function dragBy(picture: Picture, crop: Crop, right: number, down: number): Crop {
  const side = cropSide(picture, crop.zoom)
  return clampCrop(picture, { zoom: crop.zoom, x: crop.x - right * side, y: crop.y - down * side })
}

export const zoomTo = (picture: Picture, crop: Crop, zoom: number): Crop => clampCrop(picture, { ...crop, zoom })

/** Where to draw the whole picture inside a frame of `frame` pixels so that the crop fills it. */
export function placement(picture: Picture, crop: Crop, frame: number) {
  const side = cropSide(picture, crop.zoom)
  const scale = frame / side
  return { width: picture.width * scale, height: picture.height * scale, left: -(crop.x - side / 2) * scale, top: -(crop.y - side / 2) * scale }
}
