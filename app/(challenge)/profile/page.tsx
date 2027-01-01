import { Avatar } from "@/components/domain/avatar"
import { AvatarNotice } from "@/components/domain/avatar-notice"
import { AvatarPicker } from "@/components/domain/avatar-picker"
import { ChallengeLinks } from "@/components/domain/challenge-links"
import { CreateSquadForm } from "@/components/domain/create-squad-form"
import { EditName } from "@/components/domain/edit-name"
import { RoadmapIcon } from "@/components/domain/icons"
import { LinkRow } from "@/components/domain/link-row"
import { Identity } from "@/components/domain/member-initial"
import { PageHeader } from "@/components/domain/page-header"
import { ScreenSection } from "@/components/domain/screen-section"
import { SignOutForm } from "@/components/domain/sign-out-form"
import { SquadCard } from "@/components/domain/squad-card"
import { ThemePicker } from "@/components/domain/theme-picker"
import { getMyProfile } from "@/features/auth/queries"
import { getAvatarChoices, getAvatars } from "@/features/avatars/queries"
import { getChallengeContext } from "@/features/challenge/queries"
import { requireChallengeSession } from "@/features/challenge/require"
import { PushControls } from "@/features/notifications/push-controls"
import { getPushSettings } from "@/features/notifications/push-queries"
import { getMySquads } from "@/features/squads/queries"
import { challengeStatus } from "@/lib/challenge/status"

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ joined?: string }> }) {
  const [{ supabase, user }, { joined }] = await Promise.all([requireChallengeSession("/profile"), searchParams])
  const mySquads = getMySquads(supabase, user.id)
  const [{ name }, squads, pushSettings, avatars, avatarChoices] = await Promise.all([
    getMyProfile(supabase, user.id),
    mySquads,
    getPushSettings(supabase),
    mySquads.then((all) => getAvatars(supabase, all.flatMap((squad) => squad.members.map((member) => member.userId)))),
    getAvatarChoices(supabase, user.id),
  ])
  const challenge = squads.length ? await getChallengeContext(supabase, user.id) : null

  const today = challenge?.today
  const dayStatus = challenge?.challenge && today ? challengeStatus(challenge.challenge.startDate, today) : null

  return (
    <div className="space-y-8">
      <PageHeader title="You" />

      <AvatarNotice notice={avatarChoices.notice} />

      <section aria-label="Your profile">
        <Identity
          picture={<Avatar name={name} avatar={avatarChoices.current.avatar} size="large" />}
          controls={
            <>
              <EditName initial={name} />
              <AvatarPicker name={name} choices={avatarChoices} squads={squads} triggerClassName="h-12" />
            </>
          }
        >
          <h2 className="text-2xl leading-tight font-bold tracking-tight wrap-anywhere">{name || "Add your name"}</h2>
          <p className="text-muted-foreground mt-1 wrap-anywhere">
            {squads[0]?.name ?? "No squad yet"}
            {dayStatus ? (
              <>
                {" · "}
                <span className="whitespace-nowrap">{dayStatus}</span>
              </>
            ) : null}
          </p>
        </Identity>
      </section>

      {joined && squads.length > 0 ? (
        <p role="status" className="bg-card rounded-2xl px-4 py-3 font-semibold wrap-anywhere">
          You joined {squads[squads.length - 1].name}.
        </p>
      ) : null}

      {challenge ? <ChallengeLinks ctx={challenge} /> : null}

      {squads.length > 0 ? (
        squads.map((squad) => <SquadCard key={squad.id} squad={squad} myUserId={user.id} avatars={avatars} pictures={avatarChoices.squadPictures[squad.id] ?? []} />)
      ) : (
        <ScreenSection title="Your squad" description="Start a private squad and invite your friends. Got an invite link? Open it to join.">
          <CreateSquadForm />
        </ScreenSection>
      )}

      <div className="border-y">
        <LinkRow href="/roadmaps" icon={RoadmapIcon} label="Personal roadmaps" />
      </div>

      <PushControls initial={pushSettings} publicKey={process.env.VAPID_PUBLIC_KEY || ""} />

      <ScreenSection title="Appearance" description="System follows your phone's setting.">
        <ThemePicker />
      </ScreenSection>

      <div className="space-y-3">
        <SignOutForm userId={user.id} />
        <p className="text-muted-foreground text-center text-sm wrap-anywhere">Signed in as {user.email}</p>
      </div>
    </div>
  )
}
