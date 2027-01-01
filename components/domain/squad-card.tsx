import { Avatar } from "@/components/domain/avatar"
import { AvatarRemove } from "@/components/domain/avatar-remove"
import { AvatarSquadSet } from "@/components/domain/avatar-squad-set"
import { InviteLinkPanel } from "@/components/domain/invite-link-panel"
import { ScreenSection } from "@/components/domain/screen-section"
import type { MemberAvatar, SquadPicture } from "@/features/avatars/queries"
import type { Squad } from "@/features/squads/queries"

/** One squad: name, your role, the members (admin marked), and for admins the squad pictures and invite link. */
export function SquadCard({ squad, myUserId, avatars, pictures }: { squad: Squad; myUserId: string; avatars: Map<string, MemberAvatar>; pictures: SquadPicture[] }) {
  const isAdmin = squad.myRole === "admin"
  return (
    <ScreenSection
      title={squad.name}
      description={
        <>
          {isAdmin ? "You're the admin" : "You're a member"} · {squad.members.length} {squad.members.length === 1 ? "person" : "people"}
        </>
      }
    >
      <ul aria-label={`${squad.name} members`} className="divide-y border-y">
        {squad.members.map((member) => {
          const picture = avatars.get(member.userId)
          return (
            <li key={member.userId} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <Avatar name={member.handle} avatar={picture?.avatar} />
              <span className="min-w-0 flex-1 wrap-anywhere">
                {member.handle}
                {member.userId === myUserId ? <span className="text-muted-foreground"> (you)</span> : null}
              </span>
              {member.role === "admin" ? <span className="text-muted-foreground shrink-0 text-sm">Admin</span> : null}
              {isAdmin && member.userId !== myUserId && picture?.uploaded && picture.avatar ? (
                <AvatarRemove name={member.handle} pictureId={picture.avatar} />
              ) : null}
            </li>
          )
        })}
      </ul>
      {isAdmin ? <AvatarSquadSet squad={squad} pictures={pictures} /> : null}
      {isAdmin ? <InviteLinkPanel squadId={squad.id} squadName={squad.name} /> : null}
    </ScreenSection>
  )
}
