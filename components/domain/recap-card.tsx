import { Avatar } from "@/components/domain/avatar"
import { ProofImage } from "@/components/domain/proof-image"
import { recapPhotoText, recapText, type RecapPhoto, type WeeklyRecap } from "@/lib/challenge/recap"
import { photoUrl } from "@/lib/proof/url"

/** A finished week (T-109): the photo friends reacted to most as its cover, then the week in a few lines. */
export function RecapCard({ recap, userId, avatar }: { recap: WeeklyRecap; userId: string; avatar?: string | null }) {
  const { squad, first, mine, ending } = recapText(recap, userId)
  return (
    <section aria-labelledby="recap-heading" className="space-y-5">
      {recap.photo ? <Cover photo={recap.photo} avatar={avatar} /> : null}
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 id="recap-heading" className="text-[1.75rem] leading-tight font-bold tracking-tight">
            Week {recap.week} recap
          </h2>
          <p className="text-muted-foreground text-sm font-medium">{recap.status === "final" ? "Final" : "Provisional"}</p>
        </div>
        <ul className="divide-y border-y">
          {[...squad, first, mine].filter((line) => line !== null).map((line) => (
            <li key={line} className="py-3 font-semibold wrap-anywhere">
              {line}
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground pt-1">{ending}</p>
      </div>
    </section>
  )
}

function Cover({ photo, avatar }: { photo: RecapPhoto; avatar?: string | null }) {
  const { alt, caption } = recapPhotoText(photo)
  return (
    <figure className="bleed">
      <ProofImage src={photoUrl(photo.path, "medium")} alt={alt} lazy={false} className="aspect-square w-full" />
      <figcaption className="flex items-center gap-2.5 px-4 pt-3">
        <Avatar name={photo.name} avatar={avatar} />
        <span className="min-w-0">
          <span className="block font-semibold">Most loved photo</span>
          <span className="text-muted-foreground block text-sm wrap-anywhere">{caption}</span>
        </span>
      </figcaption>
    </figure>
  )
}
