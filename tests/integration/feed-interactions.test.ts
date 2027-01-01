import { randomUUID } from "node:crypto"

import { beforeAll, describe, expect, it } from "vitest"

import sampleChallenge from "@/docs/product/config/sample-challenge.json"

import { admin, anonClient, psql, signedInUser, type TestUser } from "./supabase"

let owner: TestUser, author: TestUser, peer: TestUser, removed: TestUser, outsider: TestUser
let groupId: string, otherGroupId: string, joinEventId: string

const summary = (user: TestUser, ids: string[]) =>
  user.client.rpc("get_feed_interaction_summaries", { p_event_ids: ids })
const react = (user: TestUser, eventId: string, reaction: string | null) =>
  user.client.rpc("set_feed_reaction", { p_event_id: eventId, p_reaction: reaction })
const post = (user: TestUser, eventId: string, body: string | null, requestId = randomUUID()) =>
  user.client.rpc("post_feed_comment", { p_event_id: eventId, p_request_id: requestId, p_body: body })
const comments = (user: TestUser, eventId: string, page = {}) =>
  user.client.rpc("list_feed_comments", { p_event_id: eventId, ...page })
const remove = (user: TestUser, eventId: string, commentId: string) =>
  user.client.rpc("remove_feed_comment", { p_event_id: eventId, p_comment_id: commentId })

async function completion(group = groupId, actor = author) {
  const eventId = randomUUID()
  const result = await admin.from("activity_events").insert({
    id: eventId,
    type: "task_completed",
    group_id: group,
    actor_id: actor.id,
    event_key: `test-completion:${eventId}`,
    payload: { slot_id: "nutrition", xp: 15, day: 1 },
  })
  expect(result.error).toBeNull()
  return eventId
}

beforeAll(async () => {
  ;[owner, author, peer, removed, outsider] = await Promise.all(
    ["interaction-admin", "interaction-author", "interaction-peer", "interaction-removed", "interaction-outsider"].map(signedInUser),
  )
  const group = await owner.client.rpc("create_group", { p_name: "Interaction squad" })
  expect(group.error).toBeNull()
  groupId = group.data
  const otherGroup = await outsider.client.rpc("create_group", { p_name: "Separate squad" })
  expect(otherGroup.error).toBeNull()
  otherGroupId = otherGroup.data
  const invite = await owner.client.rpc("create_invite", { p_group_id: groupId })
  expect(invite.error).toBeNull()
  for (const member of [author, peer, removed]) {
    expect((await member.client.rpc("join_group", { p_token: invite.data })).error).toBeNull()
  }
  const event = await owner.client.from("activity_events").select("id").eq("type", "member_joined").eq("actor_id", owner.id).single()
  expect(event.error).toBeNull()
  joinEventId = event.data!.id
})

describe("Friends interactions", () => {
  it("batches visible summaries and counts one current reaction per member", async () => {
    const eventId = await completion()
    const secondEventId = await completion()
    expect((await react(author, eventId, "clap")).error).toBeNull()
    expect((await react(author, eventId, "clap")).error).toBeNull()
    expect((await react(peer, eventId, "clap")).error).toBeNull()
    const changed = await react(author, eventId, "heart")
    expect(changed.error).toBeNull()
    expect(changed.data).toMatchObject({ reaction_counts: { clap: 1, heart: 1 }, viewer_reaction: "heart" })
    expect((await react(author, eventId, "other")).error?.code).toBe("22023")

    const all = await summary(author, [eventId, secondEventId, joinEventId, eventId, randomUUID()])
    expect(all.error).toBeNull()
    expect(all.data).toEqual(expect.arrayContaining([
      { event_id: eventId, comment_count: 0, reaction_counts: { clap: 1, heart: 1 }, viewer_reaction: "heart" },
      { event_id: secondEventId, comment_count: 0, reaction_counts: {}, viewer_reaction: null },
    ]))
    expect(all.data).toHaveLength(2)
    expect((await react(author, eventId, null)).error).toBeNull()
    const cleared = await react(author, eventId, null)
    expect(cleared.error).toBeNull()
    expect(cleared.data).toMatchObject({ reaction_counts: { clap: 1 }, viewer_reaction: null })
    expect((await summary(author, Array.from({ length: 51 }, () => eventId))).error?.code).toBe("22023")
  })

  it("accepts a short plain-text comment once across simultaneous retries", async () => {
    const eventId = await completion()
    const requestId = randomUUID()
    const text = "<strong>Great work!</strong>"
    const [first, retry] = await Promise.all([
      post(author, eventId, ` \t${text}\n`, requestId),
      post(author, eventId, text, requestId),
    ])
    expect(first.error).toBeNull()
    expect(retry.error).toBeNull()
    expect(first.data).toEqual(retry.data)
    expect(first.data).toMatchObject({ comment: { body: text, is_mine: true, can_delete: true }, comment_count: 1 })
    expect((await post(author, eventId, "Changed text", requestId)).error?.code).toBe("22023")
    expect((await post(author, eventId, null)).error?.code).toBe("22023")
    expect((await post(author, eventId, " \t\n ")).error?.code).toBe("22023")
    expect((await post(author, eventId, "🙂".repeat(501))).error?.code).toBe("22023")
    expect((await post(author, eventId, "🙂".repeat(500))).error).toBeNull()
    expect((await summary(peer, [eventId])).data).toEqual([
      { event_id: eventId, comment_count: 2, reaction_counts: {}, viewer_reaction: null },
    ])
    const thread = await comments(peer, eventId)
    expect(thread.error).toBeNull()
    expect(thread.data).toHaveLength(2)
    expect(thread.data[1]).toMatchObject({ body: text, is_mine: false, can_delete: false })
    expect(thread.data[1]).not.toHaveProperty("request_id")
    expect(thread.data[1]).not.toHaveProperty("user_id")
  })

  it("uses a bounded keyset page even when the cursor row is removed", async () => {
    const eventId = await completion()
    const otherEventId = await completion()
    expect((await post(peer, otherEventId, "Other card")).error).toBeNull()
    for (const body of ["First", "Second", "Third"]) {
      expect((await post(author, eventId, body)).error).toBeNull()
    }
    const initial = await comments(author, eventId, { p_page_size: 2 })
    expect(initial.error).toBeNull()
    expect(initial.data.map((row: { body: string }) => row.body)).toEqual(["Third", "Second"])
    const cursor = initial.data[1]
    expect((await remove(author, eventId, cursor.id)).error).toBeNull()
    const next = await comments(author, eventId, { p_before_at: cursor.created_at, p_before_id: cursor.id, p_page_size: 2 })
    expect(next.error).toBeNull()
    expect(next.data.map((row: { body: string }) => row.body)).toEqual(["First"])
    expect((await comments(owner, eventId, { p_page_size: 51 })).error?.code).toBe("22023")
    expect((await comments(owner, eventId, { p_before_id: cursor.id })).error?.code).toBe("22023")
  })

  it("allows author removal and squad admin moderation without restoring a removed comment on retry", async () => {
    const eventId = await completion()
    const anotherEventId = await completion()
    const requestId = randomUUID()
    const receipt = await post(author, eventId, "A comment to moderate", requestId)
    expect(receipt.error).toBeNull()
    const id: string = receipt.data.comment.id
    expect((await comments(owner, eventId)).data[0]).toMatchObject({ is_mine: false, can_delete: true })
    expect((await remove(peer, eventId, id)).error?.code).toBe("42501")
    expect((await remove(owner, anotherEventId, id)).error?.code).toBe("42501")
    expect((await remove(owner, eventId, id)).data).toBe(0)
    expect((await remove(owner, eventId, id)).data).toBe(0)
    expect((await post(author, eventId, "A comment to moderate", requestId)).error?.message).toBe("comment_removed")
    const thread = await comments(author, eventId)
    expect(thread.error).toBeNull()
    expect(thread.data).toEqual([])
    expect(psql(`select body is null from public.feed_comments where id = '${id}'`)).toEqual(["t"])
  })

  it("allows perfect days and milestones for active members only, and refuses every other event type (T-107)", async () => {
    const special = async (type: string, actor: string | null = author.id) => {
      const id = randomUUID()
      const { error } = await admin.from("activity_events").insert({ id, type, group_id: groupId, actor_id: actor, event_key: `test-special:${id}`, payload: { day: 7 } })
      expect(error).toBeNull()
      return id
    }
    const perfect = await special("perfect_day")
    const milestone = await special("milestone_reached")
    for (const id of [perfect, milestone]) {
      expect((await react(peer, id, "heart")).data).toMatchObject({ reaction_counts: { heart: 1 }, viewer_reaction: "heart" })
      expect((await post(peer, id, "Well done!")).error).toBeNull()
      expect((await comments(author, id)).data[0]).toMatchObject({ body: "Well done!", is_mine: false })
      expect((await react(outsider, id, "heart")).error?.code).toBe("42501")
      expect((await post(outsider, id, "Hello")).error?.code).toBe("42501")
      expect((await comments(outsider, id)).error?.code).toBe("42501")
      expect((await summary(outsider, [id])).data).toEqual([])
    }
    expect((await summary(peer, [perfect, milestone])).data).toHaveLength(2)

    const formerMember = await signedInUser("interaction-former")
    const joined = await admin.from("group_members").insert({ group_id: groupId, user_id: formerMember.id, status: "removed" })
    expect(joined.error).toBeNull()
    expect((await react(formerMember, perfect, "clap")).error?.code).toBe("42501")
    expect((await summary(formerMember, [perfect])).data).toEqual([])

    for (const id of [await special("day_missed", null), await special("member_joined"), await special("goals_approved")]) {
      expect((await react(peer, id, "clap")).error?.code).toBe("42501")
      expect((await post(peer, id, "Hello")).error?.code).toBe("42501")
      expect((await comments(peer, id)).error?.code).toBe("42501")
      expect((await summary(peer, [id])).data).toEqual([])
    }
  })

  it("enforces parent eligibility and denies strangers, removed members and arbitrary event IDs", async () => {
    const eventId = await completion()
    const foreignEventId = await completion(otherGroupId, outsider)
    const receipt = await post(removed, eventId, "Earlier comment")
    expect(receipt.error).toBeNull()
    expect((await react(removed, eventId, "fire")).error).toBeNull()
    const markRemoved = await admin.from("group_members").update({ status: "removed" }).eq("group_id", groupId).eq("user_id", removed.id)
    expect(markRemoved.error).toBeNull()

    for (const [user, id] of [[outsider, eventId], [owner, foreignEventId], [removed, eventId], [author, joinEventId], [author, randomUUID()]] as const) {
      const visible = await summary(user, [id])
      expect(visible.error).toBeNull()
      expect(visible.data).toEqual([])
      expect((await comments(user, id)).error?.code).toBe("42501")
      expect((await react(user, id, null)).error?.code).toBe("42501")
      expect((await post(user, id, "Hello")).error?.code).toBe("42501")
      expect((await remove(user, id, receipt.data.comment.id)).error?.code).toBe("42501")
    }
    expect((await comments(peer, eventId)).data[0]).toMatchObject({ author_name: "A former member" })
    expect((await anonClient().rpc("list_feed_comments", { p_event_id: eventId })).error).not.toBeNull()
    expect((await author.client.from("feed_comments").select("body")).error).not.toBeNull()
    expect((await owner.client.from("feed_reactions").select("user_id")).error).not.toBeNull()
  })

  it("keeps normal completion, XP, streak inputs, standings and notification behavior unchanged", async () => {
    const today = psql("select (now() at time zone 'America/New_York')::date")[0]
    const challenge = await owner.client.rpc("configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: "America/New_York" })
    expect(challenge.error).toBeNull()
    const challengeId = challenge.data
    const targets = Object.fromEntries(sampleChallenge.slots.map((slot) => [
      slot.id,
      slot.track === "personal" ? { target: "Test target", minutes: 30 } : { target: "Test target" },
    ]))
    expect((await author.client.rpc("accept_rules", { p_challenge_id: challengeId, p_version: 1 })).error).toBeNull()
    expect((await author.client.rpc("propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: targets })).error).toBeNull()
    const commitment = await owner.client.from("commitments").select("id").eq("user_id", author.id).single()
    expect(commitment.error).toBeNull()
    expect((await owner.client.rpc("approve_commitments", { p_commitment_id: commitment.data!.id })).error).toBeNull()
    const todayTasks = await author.client.rpc("get_today", { p_challenge_id: challengeId })
    expect(todayTasks.error).toBeNull()
    const nutrition = (todayTasks.data as { id: string; slot_id: string }[]).find((task) => task.slot_id === "nutrition")!
    const privateMeal = "A private meal entry"
    const completed = await author.client.rpc("complete_task", {
      p_task_id: nutrition.id,
      p_idempotency_key: randomUUID(),
      p_fields: { note: privateMeal },
    })
    expect(completed.error).toBeNull()
    const event = await peer.client.from("activity_events").select("id,payload").eq("event_key", `task_completed:${nutrition.id}`).single()
    expect(event.error).toBeNull()
    expect(event.data!.payload).toEqual({ day: 1, slot_id: "nutrition", xp: 15 })
    const eventId = event.data!.id
    const notification = await peer.client.from("notifications").select("id,read_at").eq("event_id", eventId).single()
    expect(notification.error).toBeNull()
    expect(notification.data?.read_at).toBeNull()
    expect((await peer.client.rpc("mark_notifications_read", { p_ids: [notification.data!.id] })).data).toBe(1)

    const snapshot = async () => {
      const [standings, notices, events, ledger, submissions, days] = await Promise.all([
        owner.client.rpc("get_standings", { p_challenge_id: challengeId }),
        admin.from("notifications").select("id,read_at,event_id").in("recipient_id", [owner.id, author.id, peer.id]).order("id"),
        admin.from("activity_events").select("id,payload").eq("group_id", groupId).order("id"),
        admin.from("point_ledger").select("id,amount").eq("challenge_id", challengeId).order("id"),
        admin.from("submissions").select("id,fields").eq("daily_task_id", nutrition.id),
        admin.from("daily_results").select("*").eq("challenge_id", challengeId).order("day_index").order("user_id"),
      ])
      for (const result of [standings, notices, events, ledger, submissions, days]) expect(result.error).toBeNull()
      return [standings.data, notices.data, events.data, ledger.data, submissions.data, days.data]
    }
    const before = await snapshot()
    expect((await react(peer, eventId, "clap")).error).toBeNull()
    expect((await post(peer, eventId, "Well done!")).error).toBeNull()
    expect(await snapshot()).toEqual(before)
    expect((await peer.client.from("submissions").select("fields").eq("daily_task_id", nutrition.id)).data).toEqual([])
    expect(JSON.stringify((await comments(peer, eventId)).data)).not.toContain(privateMeal)
  })

  it("grants only authenticated RPC access and keeps the RLS-enabled storage tables behind it", () => {
    expect(psql(`
      select tablename || ' ' || rowsecurity from pg_tables
      where schemaname = 'public' and tablename in ('feed_comments', 'feed_reactions') order by tablename
    `)).toEqual(["feed_comments true", "feed_reactions true"])
    for (const fn of [
      "get_feed_interaction_summaries(uuid[])",
      "list_feed_comments(uuid,timestamptz,uuid,integer)",
      "set_feed_reaction(uuid,text)",
      "post_feed_comment(uuid,uuid,text)",
      "remove_feed_comment(uuid,uuid)",
    ]) {
      expect(psql(`select has_function_privilege('anon', 'public.${fn}', 'EXECUTE'),
                         has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE')`)).toEqual(["f|t"])
    }
  })
})
