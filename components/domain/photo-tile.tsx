import { PhotoButton } from "@/components/domain/photo-viewer"
import { ProofImage } from "@/components/domain/proof-image"
import { photoTitle, type TaskPhoto } from "@/lib/feed/photos"
import { photoUrl } from "@/lib/proof/url"

/** One photo on the wall, with whose it is on it. */
export function PhotoTile({ photo }: { photo: TaskPhoto }) {
  return (
    <PhotoButton photo={photo} className="relative">
      <ProofImage src={photoUrl(photo.id, "small")} alt={`${photoTitle(photo)} photo, day ${photo.day}`} className="aspect-square w-full" />
      <span aria-hidden="true" className="scrim absolute inset-x-0 bottom-0 px-2 pt-0.5 pb-1.5 text-left text-[13px] leading-tight font-semibold wrap-anywhere">
        <span className="relative">{photo.isMe ? "You" : photo.name}</span>
      </span>
    </PhotoButton>
  )
}
