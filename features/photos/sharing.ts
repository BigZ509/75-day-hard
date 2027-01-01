/** Why setPhotoSharing changed nothing. `failed` also covers a server that couldn't be reached. */
export type PhotoSharingError = "forbidden" | "not_authenticated" | "failed"

/** What to say after a failure, always including who still sees the photo (T-110 criterion 39). */
export function photoSharingMessage(error: PhotoSharingError, stillShared: boolean): string {
  const audience = stillShared ? "Your squad can still see this photo." : "Only you can still see this photo."
  if (error === "not_authenticated") return `Sign in again to change this. ${audience}`
  if (error === "forbidden") return `This photo can't be changed. ${audience}`
  return `That didn't save. Try again. ${audience}`
}
