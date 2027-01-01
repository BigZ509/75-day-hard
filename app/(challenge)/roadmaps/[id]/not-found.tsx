import { SubpageHeader } from "@/components/domain/subpage-header"

/** A roadmap that doesn't exist, or belongs to someone else: the same words for both, so nothing is revealed. */
export default function RoadmapNotFound() {
  return (
    <SubpageHeader title="404" back="/roadmaps" backLabel="Roadmaps">
      <p className="mt-2">This page could not be found.</p>
    </SubpageHeader>
  )
}
