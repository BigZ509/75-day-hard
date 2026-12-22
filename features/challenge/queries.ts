import type { SupabaseClient } from "@supabase/supabase-js"

import { getCurrentSquad, type Squad } from "@/features/squads/queries"
import { todayInZone, type DateKey } from "@/lib/challenge/day"
import type { Preset, Targets } from "@/lib/challenge/presets"

export interface ChallengeSummary {
  id: string
  startDate: DateKey
  timezone: string
  rulesVersion: number
}

export interface RuleSlot {
  id: string
  track: "shared" | "personal"
  xp: number
  evidence: string[]
}

export interface Commitment {
  id: string
  userId: string
  version: number
  preset: Preset
  targets: Targets
  status: "proposed" | "approved" | "superseded"
  effectiveWeek: number | null
  selfApproved: boolean
}

export interface ChallengeContext {
  userId: string
  squad: Squad | null
  challenge: ChallengeSummary | null
  rules: { version: number; status: string; slots: RuleSlot[] } | null
  today: DateKey | null
  acceptedRules: boolean
  myApproved: Commitment | null
  myPending: Commitment | null
  /** Proposals waiting for the admin (admins only), with the member's name */
  pending: (Commitment & { handle: string })[]
}

function toCommitment(row: Record<string, unknown>): Commitment {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    version: row.version as number,
    preset: row.preset as Preset,
    targets: row.targets as Targets,
    status: row.status as Commitment["status"],
    effectiveWeek: (row.effective_week as number | null) ?? null,
    selfApproved: Boolean(row.self_approved),
  }
}

/** Minimal challenge lookup for routes that only need the challenge window and timezone. */
export async function getChallengeSummary(supabase: SupabaseClient, groupId: string): Promise<ChallengeSummary | null> {
  const { data: row, error } = await supabase
    .from("challenges")
    .select("id, start_date, timezone, rules_version")
    .eq("group_id", groupId)
    .maybeSingle()
  if (error) throw new Error(`Challenge (challenge): ${error.message}`)
  if (!row) return null
  return {
    id: row.id as string,
    startDate: row.start_date as DateKey,
    timezone: row.timezone as string,
    rulesVersion: row.rules_version as number,
  }
}

/** Where the signed-in user stands in setup, read as that user (RLS). The first squad is the current one. */
export async function getChallengeContext(supabase: SupabaseClient, userId: string): Promise<ChallengeContext> {
  const empty: ChallengeContext = { userId, squad: null, challenge: null, rules: null, today: null, acceptedRules: false, myApproved: null, myPending: null, pending: [] }
  const squad = await getCurrentSquad(supabase, userId)
  if (!squad) return empty
  // A failed read is an error, never "not set up yet" (final review R1): the page shows an error and a retry.
  const fail = (what: string, error: { message: string } | null) => {
    if (error) throw new Error(`Challenge (${what}): ${error.message}`)
  }
  const challenge = await getChallengeSummary(supabase, squad.id)
  if (!challenge) return { ...empty, squad }
  const [{ data: rules, error: rulesError }, { data: acceptance, error: acceptanceError }, { data: commitments, error: commitmentsError }] = await Promise.all([
    supabase.from("challenge_rules").select("version, status, slots").eq("challenge_id", challenge.id).eq("version", challenge.rulesVersion).single(),
    supabase.from("rule_acceptances").select("user_id").eq("challenge_id", challenge.id).eq("version", challenge.rulesVersion).eq("user_id", userId).maybeSingle(),
    supabase.from("commitments").select("id, user_id, version, preset, targets, status, effective_week, self_approved").eq("challenge_id", challenge.id).neq("status", "superseded").order("version", { ascending: false }),
  ])
  fail("rules", rulesError)
  fail("rule acceptance", acceptanceError)
  fail("commitments", commitmentsError)
  const all = (commitments ?? []).map(toCommitment)
  const mine = all.filter((c) => c.userId === userId)
  const handleOf = new Map(squad.members.map((m) => [m.userId, m.handle]))
  return {
    userId,
    squad,
    challenge,
    rules: rules ? { version: rules.version as number, status: rules.status as string, slots: rules.slots as RuleSlot[] } : null,
    today: todayInZone(challenge.timezone),
    acceptedRules: Boolean(acceptance),
    myApproved: mine.find((c) => c.status === "approved") ?? null,
    myPending: mine.find((c) => c.status === "proposed") ?? null,
    pending: squad.myRole === "admin" ? all.filter((c) => c.status === "proposed").map((c) => ({ ...c, handle: handleOf.get(c.userId) ?? "Member" })) : [],
  }
}
