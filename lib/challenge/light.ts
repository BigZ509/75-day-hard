/**
 * The color of a finished frame that has no photo: the light at the time of day it was finished, pale in the morning,
 * amber in the late afternoon, blue at night. It says when, never what, so a private note or photo stays unmentioned.
 */
type Rgb = readonly [number, number, number]

/** Hour of the day to sky color; between two entries the color is blended. */
const SKY: readonly (readonly [number, Rgb])[] = [
  [0, [27, 37, 64]],
  [5, [51, 69, 107]],
  [6.4, [207, 157, 146]],
  [8, [238, 210, 176]],
  [10, [195, 221, 224]],
  [13, [143, 195, 217]],
  [15.3, [180, 210, 198]],
  [16.4, [239, 199, 126]],
  [17.6, [229, 143, 94]],
  [18.6, [180, 88, 90]],
  [19.4, [86, 96, 124]],
  [22, [38, 53, 89]],
  [24, [27, 37, 64]],
]
const DARK: Rgb = [3, 5, 6]
const LIGHT: Rgb = [255, 255, 255]

const mix = (a: Rgb, b: Rgb, amount: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * amount)) as unknown as Rgb
const css = (c: Rgb) => `rgb(${c.join(" ")})`

function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: Rgb, b: Rgb): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}

export interface Light {
  /** The frame's color */
  color: string
  /** Text on it: always at least 4.5:1 */
  ink: string
  /** Two quieter tones for the task's shape */
  shape: string
  shade: string
  contrast: number
}

/** `minute` is the minute of the day (0 to 1439) in the challenge's time zone; see minuteOfDay. */
export function lightAt(minute: number): Light {
  const hour = (((minute % 1440) + 1440) % 1440) / 60
  const next = SKY.findIndex(([at]) => at > hour)
  const [from, to] = [SKY[next - 1], SKY[next]]
  const color = mix(from[1], to[1], (hour - from[0]) / (to[0] - from[0]))
  const ink = contrast(color, DARK) >= contrast(color, LIGHT) ? DARK : LIGHT
  return {
    color: css(color),
    ink: css(ink),
    shape: css(mix(color, LIGHT, ink === DARK ? 0.42 : 0.24)),
    shade: css(mix(color, ink, ink === DARK ? 0.13 : 0.1)),
    contrast: contrast(color, ink),
  }
}

/** "6:05 PM" for 1085: the time on a frame. */
export function clockLabel(minute: number): string {
  return `${((Math.floor(minute / 60) + 11) % 12) + 1}:${String(minute % 60).padStart(2, "0")} ${minute < 720 ? "AM" : "PM"}`
}

/** Minutes since midnight on the clock of `timeZone` (daylight saving included). */
export function minuteOfDay(iso: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso))
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0)
  return value("hour") * 60 + value("minute")
}
