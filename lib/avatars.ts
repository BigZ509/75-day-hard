/**
 * Profile avatars (T-111). Stored and passed around as one value: null (show the initial), a built-in id below, or the id
 * of a private picture, which only /api/avatar serves. The name always stays next to an avatar, so it is decorative.
 */
export interface BuiltInAvatar {
  id: string
  name: string
}

/** The art is components/domain/avatar-art/<id>.svg. Never rename an id: members have it saved. */
export const AVATAR_CHARACTERS: readonly BuiltInAvatar[] = [
  { id: "side-eye", name: "Side Eye" },
  { id: "no-comment", name: "No Comment" },
  { id: "long-haul", name: "Long Haul" },
  { id: "low-battery", name: "Low Battery" },
  { id: "final-lap", name: "Final Lap" },
  { id: "night-owl", name: "Night Owl" },
  { id: "calm-rival", name: "Calm Rival" },
  { id: "hype", name: "Hype" },
  { id: "cold-brew", name: "Cold Brew" },
  { id: "after-hours", name: "After Hours" },
  { id: "slow-burn", name: "Slow Burn" },
  { id: "grace-period", name: "Grace Period" },
]

export const AVATAR_THINGS: readonly BuiltInAvatar[] = [
  { id: "night-rig", name: "Night rig" },
  { id: "open-road", name: "Open road" },
  { id: "mountain", name: "Mountain" },
  { id: "cactus", name: "Cactus" },
  { id: "campfire", name: "Campfire" },
  { id: "kettlebell", name: "Kettlebell" },
  { id: "dumbbell", name: "Dumbbell" },
  { id: "high-top", name: "High-top sneaker" },
  { id: "alarm-clock", name: "Early alarm" },
  { id: "thermos", name: "Thermos" },
  { id: "diner-mug", name: "Diner mug" },
  { id: "fried-egg", name: "Sunny side up" },
  { id: "pizza-slice", name: "Midnight slice" },
  { id: "noodle-bowl", name: "Noodle bowl" },
  { id: "book-stack", name: "Book stack" },
  { id: "desk-lamp", name: "Late desk lamp" },
  { id: "cassette", name: "Mixtape" },
  { id: "headphones", name: "Headphones" },
  { id: "fuzzy-dice", name: "Fuzzy dice" },
  { id: "traffic-cone", name: "Traffic cone" },
]

const BUILT_IN = new Map([...AVATAR_CHARACTERS, ...AVATAR_THINGS].map((avatar) => [avatar.id, avatar]))
const PICTURE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

export const isPictureId = (value: string): boolean => PICTURE_ID.test(value)
export const pictureUrl = (id: string): string => `/api/avatar?id=${id}`

/** What to draw. Null means the initial: nothing chosen, or an id this version of the app doesn't know (or no longer). */
export function resolveAvatar(value: string | null | undefined): { builtIn: BuiltInAvatar } | { picture: string } | null {
  if (!value) return null
  const builtIn = BUILT_IN.get(value)
  if (builtIn) return { builtIn }
  return isPictureId(value) ? { picture: value } : null
}

/** A picture's name in a squad set, tidied like a squad name. The database repeats the length check. */
export const PICTURE_NAME_MAX = 40
export const normalizePictureName = (raw: string): string => raw.replace(/\s+/g, " ").trim()
export const isPictureName = (name: string): boolean => name.length > 0 && Array.from(name).length <= PICTURE_NAME_MAX

/** The most the server accepts. The browser sends a cropped square of roughly a tenth of this. */
export const MAX_AVATAR_UPLOAD_BYTES = 3 * 1024 * 1024

export const AVATAR_ERRORS = {
  not_authenticated: "Sign in again to change this.",
  forbidden: "That isn't available anymore. Nothing changed.",
  invalid_avatar: "That isn't available anymore. Nothing changed.",
  invalid_name: "Give the picture a name of 1 to 40 characters.",
  not_an_image: "That file couldn't be read as a picture. Try a JPEG, PNG or WebP. Nothing changed.",
  too_large: "That picture is too large. Try a smaller one. Nothing changed.",
  rate_limited: "That's a lot of uploads. Wait an hour and try again. Nothing changed.",
  set_full: "The squad set is full. Remove a picture first.",
  superseded: "You picked something newer while this was uploading, so this picture wasn't used.",
  failed: "That didn't save. Check your connection and try again. Nothing changed.",
} as const
export type AvatarError = keyof typeof AVATAR_ERRORS

/** Any error code from the server, or anything else that went wrong, as one of ours. */
export const avatarError = (code: unknown): AvatarError => (typeof code === "string" && Object.hasOwn(AVATAR_ERRORS, code) ? (code as AvatarError) : "failed")
