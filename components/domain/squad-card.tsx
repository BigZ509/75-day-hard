import { InviteLinkPanel } from "@/components/domain/invite-link-panel"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { Squad } from "@/features/squads/queries"

/** One squad: name, your role, the members (admin marked), and for admins the invite link. */
export function SquadCard({ squad, myUserId }: { squad: Squad; myUserId: string }) {
  const isAdmin = squad.myRole === "admin"
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="wrap-anywhere">{squad.name}</h2>
        </CardTitle>
        <CardDescription>
          {isAdmin ? "You're the admin" : "You're a member"} · {squad.members.length} {squad.members.length === 1 ? "person" : "people"}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <ul aria-label={`${squad.name} members`} className="divide-border divide-y">
          {squad.members.map((member) => (
            <li key={member.userId} className="flex min-h-11 items-center justify-between gap-3 py-2">
              <span className="min-w-0 truncate font-medium">
                {member.handle}
                {member.userId === myUserId ? <span className="text-muted-foreground font-normal"> (you)</span> : null}
              </span>
              {member.role === "admin" ? (
                <span className="bg-muted text-foreground shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium">Admin</span>
              ) : null}
            </li>
          ))}
        </ul>
        {isAdmin ? <InviteLinkPanel squadId={squad.id} squadName={squad.name} /> : null}
      </CardContent>
    </Card>
  )
}
