/** The first character of a name for an avatar circle, uppercase. Whole characters, so an emoji isn't cut in half. */
export function initialOf(name: string): string {
  return (Array.from(name.trim())[0] ?? "?").toUpperCase()
}
