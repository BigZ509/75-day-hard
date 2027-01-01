import { ChevronRight } from "lucide-react"
import Link from "next/link"

import { ProofImage } from "@/components/domain/proof-image"
import { photoUrl } from "@/lib/proof/url"

interface RecapRowProps {
  week: number
  href: string
  /** The week's most loved shared photo, if there is one; caption from recapPhotoText */
  photo?: { path: string; caption: string } | null
}

/** On the first day of a new week: last week in one row that opens its recap on Ranks (T-109, criterion 51). */
export function RecapRow({ week, href, photo }: RecapRowProps) {
  return (
    <Link href={href} className="bg-card bleed focus-visible:ring-ring flex min-h-20 items-stretch focus-visible:ring-3 focus-visible:outline-none focus-visible:ring-inset">
      {photo ? <ProofImage src={photoUrl(photo.path, "small")} alt="" className="w-32 shrink-0 self-stretch" /> : null}
      <span className="flex min-w-0 flex-1 items-center gap-3 px-4 py-4">
        <span className="min-w-0 flex-1">
          <span className="block text-xl leading-tight font-bold tracking-tight">Week {week} recap</span>
          <span className="text-muted-foreground mt-1 block text-sm wrap-anywhere">{photo ? `Most loved photo: ${photo.caption}` : "How the squad did, together."}</span>
        </span>
        <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
      </span>
    </Link>
  )
}
