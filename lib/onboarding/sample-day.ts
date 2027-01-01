/** Drawn sample graphics and invented example squad data for the /start intro. Zero remote files, zero real data. */

const svgUrl = (width: number, height: number, body: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`
  )}`

/** Drawn road at dawn (honors truckers and early movers). */
export const SAMPLE_ROAD_SVG = svgUrl(
  600,
  750,
  `<path fill="#e7a682" d="M0 0h600v750H0z"/>` +
    `<circle cx="410" cy="280" r="70" fill="#fcebc2"/>` +
    `<path fill="#7c5d78" d="M0 390l170-110 140 90 120-70 170 90v360H0z"/>` +
    `<path fill="#34383f" d="M0 440h600v310H0z"/>` +
    `<path fill="#585e68" d="M270 440h60l190 310H80z"/>` +
    `<path fill="#f2d98a" d="M296 470h8l4 60h-16zM290 570h20l6 180h-32z"/>`
)

/** Drawn sunlit kettlebell on a wood floor (inspired by Today's Workout frame). */
export const SAMPLE_WORKOUT_SVG = svgUrl(
  600,
  750,
  `<path fill="#b8b2a6" d="M0 0h600v540H0z"/>` +
    `<path fill="#cec8bc" d="M120 0h105l215 540H330zM320 0h90l190 480v60h-60z"/>` +
    `<path fill="#8e6847" d="M0 540h600v210H0z"/>` +
    `<path fill="#775538" d="M0 605h600v6H0zM0 675h600v6H0z"/>` +
    `<ellipse cx="300" cy="610" rx="130" ry="26" fill="#3a2a1d" opacity="0.45"/>` +
    `<g transform="translate(300 410) scale(0.82) translate(-300 -410)">` +
    `<path fill="none" stroke="#1e3f8f" stroke-width="46" stroke-linecap="round" d="M210 340v-90c0-66 42-110 90-110s90 44 90 110v90"/>` +
    `<circle cx="300" cy="445" r="170" fill="#234aa6"/>` +
    `<circle cx="242" cy="390" r="65" fill="#3662c8" opacity="0.45"/>` +
    `<circle cx="300" cy="450" r="56" fill="none" stroke="#8fb0f5" stroke-width="5" opacity="0.7"/>` +
    `</g>`
)

/** Drawn overhead meal plate on a warm wooden table. */
export const SAMPLE_MEAL_SVG = svgUrl(
  600,
  600,
  `<path fill="#6d4f38" d="M0 0h600v600H0z"/>` +
    `<path fill="#5e432e" d="M0 140h600v8H0zM0 300h600v8H0zM0 460h600v8H0z"/>` +
    `<circle cx="300" cy="300" r="240" fill="#ece8de"/>` +
    `<circle cx="300" cy="300" r="198" fill="#faf7f0"/>` +
    `<path d="M300 300 L300 114 A186 186 0 0 1 482 332 Z" fill="#709c41"/>` +
    `<path d="M300 300 L482 332 A186 186 0 0 1 286 485 Z" fill="#d97b38"/>` +
    `<path d="M300 300 L286 485 A186 186 0 0 1 118 286 Z" fill="#7f2b30"/>` +
    `<path d="M300 300 L118 286 A186 186 0 0 1 300 114 Z" fill="#e6cf8b"/>` +
    `<circle cx="220" cy="215" r="13" fill="#d4b14d"/><circle cx="258" cy="186" r="11" fill="#d4b14d"/><circle cx="268" cy="238" r="10" fill="#d4b14d"/>` +
    `<circle cx="395" cy="215" r="12" fill="#4f7427"/><circle cx="430" cy="260" r="10" fill="#4f7427"/>` +
    `<circle cx="360" cy="400" r="12" fill="#f0c36a"/><circle cx="408" cy="382" r="11" fill="#f0c36a"/>`
)

export interface SampleTodaySlot {
  slotId: string
  label: string
  time: string
  openDetail: string
  minute: number
  done: boolean
  order: number
  camera?: boolean
  photo?: string
}

/** Real 8-slot Today layout for Panel 1 (3 drawn photos, 3 colored time-of-day frames, 2 open frames). */
export const SAMPLE_TODAY_SLOTS: readonly SampleTodaySlot[] = [
  { slotId: "workout", label: "Workout", time: "5:24 PM", openDetail: "Photo, 20 XP", minute: 1044, done: true, order: 1, camera: true, photo: SAMPLE_WORKOUT_SVG },
  { slotId: "movement", label: "Movement", time: "7:32 AM", openDetail: "Photo, 15 XP", minute: 452, done: true, order: 2, camera: true, photo: SAMPLE_ROAD_SVG },
  { slotId: "nutrition", label: "Nutrition", time: "12:48 PM", openDetail: "Photo, 15 XP", minute: 768, done: true, order: 3, camera: true, photo: SAMPLE_MEAL_SVG },
  { slotId: "reading", label: "Reading", time: "6:50 AM", openDetail: "10 XP", minute: 410, done: true, order: 4 },
  { slotId: "hydration", label: "Hydration", time: "1:05 PM", openDetail: "5 XP", minute: 785, done: true, order: 5 },
  { slotId: "reflection", label: "Reflection", time: "2:20 PM", openDetail: "5 XP", minute: 860, done: true, order: 6 },
  { slotId: "career", label: "Career / skill", time: "6:10 PM", openDetail: "60 min, 20 XP", minute: 1090, done: false, order: 7 },
  { slotId: "personal_growth", label: "Personal growth", time: "6:45 PM", openDetail: "30 min, 10 XP", minute: 1125, done: false, order: 8 },
]

/** Invented squad members for Panel 2 ("See each other's day"). */
export const SAMPLE_SQUAD_ROWS = [
  { name: "You", avatar: "hype", done: 6, minutes: [410, 452, 768, 785, 860, 1044] },
  { name: "Maya", avatar: "cold-brew", done: 5, minutes: [390, 465, 740, 810, 1030] },
  { name: "Devon", avatar: "long-haul", done: 4, minutes: [430, 620, 755, 920] },
] as const

/** Five-day mini strip for Panel 3 showing a missed day never starts you over. */
export const SAMPLE_CALENDAR_DAYS = [
  { day: 1, state: "perfect" as const },
  { day: 2, state: "perfect" as const },
  { day: 3, state: "missed" as const },
  { day: 4, state: "perfect" as const },
  { day: 5, state: "open" as const },
]
