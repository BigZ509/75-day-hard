import { randomUUID } from "node:crypto"

import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { admin, psql, signedInUser, type TestUser } from "./supabase"
import { endpointLockHolds, openHeldTransaction, sessionsWaitingOn, settle, sqlText, withDeadline } from "./support/held-transaction"
import { nextAllowedPushAt } from "../../features/notifications/push-quiet-hours"
import { validatePushEndpoint } from "../../features/notifications/push-validation"
import { buildPushPayload, toPushPreparation } from "../../supabase/functions/dispatch-push/worker-core"
import { ACCEPTED_ENDPOINTS, REJECTED_ENDPOINTS } from "../support/push-endpoint-cases"

const NY = "America/New_York"
const b64url = (bytes: number[]) => Buffer.from(bytes).toString("base64url")
/** A valid browser key pair (uncompressed P-256 point prefix 0x04 plus a 16-byte auth secret); `seed` makes it distinct. */
const keysFor = (seed: number, prefix = 4) => ({
  p256dh: b64url([prefix, ...Array.from({ length: 64 }, (_, i) => (i + 1 + seed) % 256)]),
  auth: b64url(Array.from({ length: 16 }, (_, i) => (i + 1 + seed) % 256)),
})
const KEYS = keysFor(0)

let alice: TestUser
let bob: TestUser
let outsider: TestUser
let groupId: string

async function rpc<T>(user: TestUser, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await user.client.rpc(name, args)
  if (error) throw new Error(`${name}: ${error.message}`)
  return data as T
}

async function register(user: TestUser, endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`, keys = KEYS) {
  return rpc<string>(user, "register_push_subscription", {
    p_endpoint: endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
    p_timezone: NY,
  })
}

const subscriptionRow = (id: string) =>
  psql(`select user_id || '|' || active::text || '|' || p256dh from public.push_subscriptions where id = '${id}'`)[0]

const deliveryStatesFor = (eventId: string, subscriptionId: string) =>
  psql(
    `select d.state from private.push_delivery_outbox d join public.notifications n on n.id = d.notification_id
     where n.event_id = '${eventId}' and d.subscription_id = '${subscriptionId}'`,
  )

async function addEvent(actorId = bob.id, eventKey = `push-test:${randomUUID()}`, group = groupId, type = "member_joined", payload: Record<string, unknown> = {}) {
  const { data, error } = await admin
    .from("activity_events")
    .insert({ group_id: group, actor_id: actorId, type, payload, event_key: eventKey })
    .select("id")
    .single()
  if (error) throw error
  return { id: data.id as string, eventKey }
}

async function outboxForEvent(eventId: string, subscriptionId?: string) {
  const subClause = subscriptionId ? `and d.subscription_id = '${subscriptionId}'` : ""
  return Number(
    psql(
      `select count(*) from private.push_delivery_outbox d
       join public.notifications n on n.id = d.notification_id
       where n.event_id = '${eventId}' ${subClause}`
    )[0]
  )
}

beforeAll(async () => {
  ;[alice, bob, outsider] = await Promise.all(["push-alice", "push-bob", "push-outsider"].map(signedInUser))
  groupId = await rpc<string>(alice, "create_group", { p_name: "Push delivery test" })
  const invite = await rpc<string>(alice, "create_invite", { p_group_id: groupId })
  await rpc<string>(bob, "join_group", { p_token: invite })
  await rpc<string>(outsider, "create_group", { p_name: "Unrelated push squad" })
})

afterAll(async () => {
  await Promise.all([alice, bob, outsider].filter(Boolean).map((user) => user.client.auth.signOut()))
})

describe("push subscription privacy and settings", () => {
  it("returns owner-safe metadata while direct table reads expose no endpoint or keys", async () => {
    const subscriptionId = await register(alice)
    const settings = await rpc<{
      preferences: { enabled: boolean; paused: boolean; timezone: string | null }
      subscriptions: { id: string; endpoint_hash: string; endpoint_origin: string; active: boolean }[]
    }>(alice, "get_push_settings")
    const outsiderSettings = await rpc<{ subscriptions: unknown[] }>(outsider, "get_push_settings")

    expect(settings.preferences).toMatchObject({ enabled: true, paused: false, timezone: NY })
    expect(settings.subscriptions).toEqual([
      expect.objectContaining({ id: subscriptionId, endpoint_origin: "https://fcm.googleapis.com", active: true }),
    ])
    expect(JSON.stringify(settings)).not.toMatch(/fcm\/send|p256dh|auth/)
    expect(outsiderSettings.subscriptions).toEqual([])
    expect((await alice.client.from("push_subscriptions").select("*")).error).not.toBeNull()
    expect((await alice.client.from("notification_preferences").select("*")).error).not.toBeNull()
    expect((await bob.client.from("push_subscriptions").select("*")).error).not.toBeNull()
  })

  it("returns disabled defaults for an account that has not opted in", async () => {
    const settings = await rpc<{
      preferences: { enabled: boolean; paused: boolean; quiet_start: string | null; quiet_end: string | null; timezone: string | null }
      subscriptions: unknown[]
    }>(outsider, "get_push_settings")
    expect(settings).toEqual({
      preferences: { enabled: false, paused: false, quiet_start: null, quiet_end: null, timezone: null },
      subscriptions: [],
    })
  })

  it.each([
    ["http", "http://fcm.googleapis.com/fcm/send/token"],
    ["credentialed URL", "https://fcm.googleapis.com@evil.example/send/token"],
    ["wrong port", "https://fcm.googleapis.com:444/fcm/send/token"],
    ["trailing dot", "https://fcm.googleapis.com./fcm/send/token"],
    ["lookalike Mozilla host", "https://evilpush.services.mozilla.com/send/token"],
    ["host outside the allowlist", "https://127.0.0.1/fcm/send/token"],
  ])("rejects a subscription endpoint with %s", async (_case, endpoint) => {
    const { error } = await alice.client.rpc("register_push_subscription", {
      p_endpoint: endpoint,
      p_p256dh: KEYS.p256dh,
      p_auth: KEYS.auth,
      p_timezone: NY,
    })
    expect(error).not.toBeNull()
  })

  it("accepts and rejects exactly the endpoints TypeScript does (shared parity cases)", () => {
    const sqlAccepts = (endpoint: string) => psql(`select private.valid_push_endpoint(${sqlText(endpoint)})::text`)[0] === "true"
    for (const endpoint of ACCEPTED_ENDPOINTS) {
      expect(() => validatePushEndpoint(endpoint), endpoint).not.toThrow()
      expect(sqlAccepts(endpoint), endpoint).toBe(true)
    }
    for (const [label, endpoint] of REJECTED_ENDPOINTS) {
      expect(() => validatePushEndpoint(endpoint), label).toThrow("invalid_endpoint")
      expect(sqlAccepts(endpoint), label).toBe(false)
    }
    expect(psql(`select private.valid_push_endpoint(null) is not true`)).toEqual(["t"])
  })

  it("rejects malformed browser encryption keys", async () => {
    const { error } = await alice.client.rpc("register_push_subscription", {
      p_endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
      p_p256dh: "short",
      p_auth: KEYS.auth,
      p_timezone: NY,
    })
    expect(error).not.toBeNull()
  })

  it("rejects a null or non-0x04 p256dh key with the same code TypeScript uses", async () => {
    for (const p256dh of [null, keysFor(0, 5).p256dh]) {
      const { error } = await alice.client.rpc("register_push_subscription", {
        p_endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
        p_p256dh: p256dh,
        p_auth: KEYS.auth,
        p_timezone: NY,
      })
      expect(error?.message).toBe("invalid_p256dh")
    }
    const { error } = await alice.client.rpc("register_push_subscription", {
      p_endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
      p_p256dh: KEYS.p256dh,
      p_auth: null,
      p_timezone: NY,
    })
    expect(error?.message).toBe("invalid_auth")
  })

  it("turns push back on when a member who turned it off registers again (off-to-on)", async () => {
    const user = await signedInUser("push-off-on")
    await register(user)
    await rpc(user, "save_notification_preferences", { p_enabled: false, p_paused: false, p_quiet_start: null, p_quiet_end: null, p_timezone: NY })
    expect((await rpc<{ preferences: { enabled: boolean } }>(user, "get_push_settings")).preferences.enabled).toBe(false)

    await register(user)
    expect(psql(`select enabled::text from public.notification_preferences where user_id = '${user.id}'`)).toEqual(["true"])
    expect((await rpc<{ preferences: { enabled: boolean } }>(user, "get_push_settings")).preferences.enabled).toBe(true)
    await user.client.auth.signOut()
  })

  it("lets only the owner remove a device: another account cannot cancel the owner's queued deliveries", async () => {
    const subscriptionId = await register(alice)
    const event = await addEvent()
    expect(deliveryStatesFor(event.id, subscriptionId)).toEqual(["pending"])

    expect(await rpc<boolean>(bob, "remove_push_subscription", { p_subscription_id: subscriptionId })).toBe(false)
    expect(deliveryStatesFor(event.id, subscriptionId)).toEqual(["pending"])
    expect(subscriptionRow(subscriptionId)).toBe(`${alice.id}|true|${KEYS.p256dh}`)

    expect(await rpc<boolean>(alice, "remove_push_subscription", { p_subscription_id: subscriptionId })).toBe(true)
    expect(deliveryStatesFor(event.id, subscriptionId)).toEqual(["cancelled"])
  })

  it("serializes concurrent registrations of one endpoint on its advisory lock and cancels the former owner's delivery", async () => {
    const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`
    const [aliceKeys, aliceRaceKeys, bobKeys] = [keysFor(11), keysFor(12), keysFor(13)]
    const original = await register(alice, endpoint, aliceKeys)
    // The enqueue trigger creates the pending row Alice would lose; exactly one must exist before the race.
    const event = await addEvent()
    expect(deliveryStatesFor(event.id, original)).toEqual(["pending"])

    // statement_timeout for API requests must leave room for the whole hold below (kept under 6s).
    expect(psql(`select array_to_string(setconfig, ',') from pg_db_role_setting where setrole = 'authenticated'::regrole and setdatabase = 0`)[0]).toContain("statement_timeout=8s")

    const holder = await openHeldTransaction(
      `select pg_advisory_xact_lock(hashtextextended(${sqlText(endpoint)}, 0));`,
      () => endpointLockHolds(endpoint).granted === 1,
    )
    let aliceResult: ReturnType<typeof settle<string>> | undefined
    let bobResult: ReturnType<typeof settle<string>> | undefined
    try {
      aliceResult = settle(register(alice, endpoint, aliceRaceKeys))
      await holder.waitUntil(() => endpointLockHolds(endpoint).waiting === 1, "Alice to wait on the endpoint lock", 2500)
      bobResult = settle(register(bob, endpoint, bobKeys))
      await holder.waitUntil(() => endpointLockHolds(endpoint).waiting === 2, "Bob to wait on the endpoint lock", 2500)
    } finally {
      await holder.commit()
    }
    const [aliceOutcome, bobOutcome] = await withDeadline(Promise.all([aliceResult!, bobResult!]), 1500, "both registrations")
    if (!aliceOutcome.ok || !bobOutcome.ok) throw new Error(`registration failed: ${JSON.stringify([aliceOutcome, bobOutcome])}`)

    const [aliceId, bobId] = [aliceOutcome.value, bobOutcome.value]
    expect(subscriptionRow(bobId).startsWith(`${bob.id}|`)).toBe(true)
    expect(subscriptionRow(aliceId).startsWith(`${alice.id}|`)).toBe(true)
    if (aliceId === original) {
      // Alice updated her row first, then Bob's registration transferred the endpoint to him.
      expect(subscriptionRow(bobId)).toBe(`${bob.id}|true|${bobKeys.p256dh}`)
    } else {
      // Bob transferred first; Alice's later registration took the endpoint back as a new row.
      expect(subscriptionRow(aliceId)).toBe(`${alice.id}|true|${aliceRaceKeys.p256dh}`)
      expect(subscriptionRow(bobId)).toBe(`${bob.id}|false|${bobKeys.p256dh}`)
    }
    expect(subscriptionRow(original).split("|")[1]).toBe("false")
    expect(deliveryStatesFor(event.id, original)).toEqual(["cancelled"])
    expect(psql(`select count(*) from public.push_subscriptions where endpoint = ${sqlText(endpoint)} and active`)).toEqual(["1"])
  })

  it("refuses with endpoint_owned instead of updating another account's row that bypassed the endpoint lock", async () => {
    const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`
    // An uncommitted direct insert for Bob (no advisory lock) is invisible to Alice's deactivate step; her insert then
    // waits on the unique index and, once Bob's row commits, meets a conflict that is not hers.
    const holder = await openHeldTransaction(
      `insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_secret, timezone)
       values ('${bob.id}', ${sqlText(endpoint)}, ${sqlText(keysFor(21).p256dh)}, ${sqlText(keysFor(21).auth)}, '${NY}');`,
      () => Number(psql(`select count(*) from pg_stat_activity where state = 'idle in transaction' and query ilike ${sqlText(`%${endpoint}%`)}`)[0]) === 1,
    )
    let aliceResult: ReturnType<typeof settle<string>> | undefined
    try {
      aliceResult = settle(register(alice, endpoint, keysFor(22)))
      await holder.waitUntil(() => sessionsWaitingOn("register_push_subscription") === 1, "Alice to wait on the unique index", 2500)
    } finally {
      await holder.commit()
    }
    const outcome = await withDeadline(aliceResult!, 1500, "Alice's registration")
    expect(outcome.ok).toBe(false)
    expect(String((outcome as { error: unknown }).error)).toContain("endpoint_owned")
    expect(psql(`select user_id || '|' || active::text from public.push_subscriptions where endpoint = ${sqlText(endpoint)}`)).toEqual([`${bob.id}|true`])
  })

  it("cancels the previous owner's pending rows when a browser endpoint changes accounts", async () => {
    const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`
    const aliceSubscription = await register(alice, endpoint)
    const event = await addEvent()
    expect(await outboxForEvent(event.id, aliceSubscription)).toBe(1)

    const bobSubscription = await register(bob, endpoint)
    expect(bobSubscription).not.toBe(aliceSubscription)
    expect(await outboxForEvent(event.id, aliceSubscription)).toBe(1)
    expect(
      psql(
        `select state from private.push_delivery_outbox
         where subscription_id = '${aliceSubscription}' and notification_id in (
           select id from public.notifications where event_id = (select id from public.activity_events where event_key = '${event.eventKey}')
         )`
      ),
    ).toEqual(["cancelled"])
    expect(
      psql(`select count(*) from public.push_subscriptions where id = '${aliceSubscription}' and active = false`),
    ).toEqual(["1"])
    expect(
      psql(`select count(*) from public.push_subscriptions where id = '${bobSubscription}' and user_id = '${bob.id}' and active`),
    ).toEqual(["1"])
  })

  it("does not grant client roles access to push tables, private deliveries, Vault, or worker RPCs", () => {
    expect(
      psql(
        `select has_table_privilege('authenticated', 'public.push_subscriptions', 'SELECT')::text,
                has_table_privilege('authenticated', 'public.notification_preferences', 'SELECT')::text,
                has_table_privilege('authenticated', 'private.push_delivery_outbox', 'SELECT')::text,
                has_table_privilege('authenticated', 'vault.decrypted_secrets', 'SELECT')::text`
      ),
    ).toEqual(["false|false|false|false"])
    expect(
      psql(
        `select has_function_privilege('anon', 'public.claim_push_deliveries(integer,integer)', 'EXECUTE')::text,
                has_function_privilege('authenticated', 'public.claim_push_deliveries(integer,integer)', 'EXECUTE')::text,
                has_function_privilege('service_role', 'public.claim_push_deliveries(integer,integer)', 'EXECUTE')::text`
      ),
    ).toEqual(["false|false|true"])
  })
})

describe("atomic push outbox", () => {
  it("creates one durable delivery per active subscription for a new inbox notification", async () => {
    const first = await register(alice)
    const second = await register(alice)
    const event = await addEvent()
    expect(first).not.toBe(second)
    expect(await outboxForEvent(event.id, first)).toBe(1)
    expect(await outboxForEvent(event.id, second)).toBe(1)

    const { data: notification } = await admin.from("notifications").select("id").eq("event_id", event.id).eq("recipient_id", alice.id).single()
    const duplicate = await admin
      .from("notifications")
      .upsert({ event_id: event.id, recipient_id: alice.id }, { onConflict: "event_id,recipient_id", ignoreDuplicates: true })
    expect(duplicate.error).toBeNull()
    expect(await outboxForEvent(event.id, first)).toBe(1)
    expect(await outboxForEvent(event.id, second)).toBe(1)
    expect(notification?.id).toBeTruthy()
  })

  it("cancels a queued row when push is paused and when the recipient is removed", async () => {
    const subscriptionId = await register(alice)
    const pausedEvent = await addEvent()
    await rpc(alice, "save_notification_preferences", {
      p_enabled: true,
      p_paused: true,
      p_quiet_start: null,
      p_quiet_end: null,
      p_timezone: NY,
    })
    expect(
      psql(
        `select state from private.push_delivery_outbox d
       join public.notifications n on n.id = d.notification_id
       where n.event_id = '${pausedEvent.id}' and d.subscription_id = '${subscriptionId}'`
      ),
    ).toEqual(["cancelled"])

    await rpc(alice, "save_notification_preferences", {
      p_enabled: true,
      p_paused: false,
      p_quiet_start: null,
      p_quiet_end: null,
      p_timezone: NY,
    })
    const memberEvent = await addEvent()
    // Lease this test's own row directly: a global claim of the oldest 50 may never reach it on a database that
    // still holds due rows from earlier runs.
    const memberDelivery = psql(
      `update private.push_delivery_outbox d set state = 'leased', attempts = 1, lease_token = gen_random_uuid(), lease_until = now() + interval '3 minutes'
       from public.notifications n
       where n.id = d.notification_id and n.event_id = '${memberEvent.id}' and d.subscription_id = '${subscriptionId}' and d.state = 'pending'
       returning d.id || '|' || d.lease_token`
    )[0]
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", groupId).eq("user_id", alice.id)
    expect(memberDelivery).toBeTruthy()
    const [memberDeliveryId, memberLeaseToken] = memberDelivery!.split("|")
    const removed = await admin.rpc("prepare_push_delivery", { p_delivery_id: memberDeliveryId, p_lease_token: memberLeaseToken })
    expect(removed.data).toMatchObject({ state: "lease_lost" })
    expect(psql(`select state from private.push_delivery_outbox where id = '${memberDeliveryId}'`)).toEqual(["cancelled"])
  })

  it("treats provider redirects as permanent failures", async () => {
    const subscriptionId = await register(bob)
    const event = await addEvent(alice.id)
    const deliveryId = psql(`select d.id from private.push_delivery_outbox d join public.notifications n on n.id=d.notification_id where n.event_id='${event.id}' and d.subscription_id='${subscriptionId}'`)[0]
    const token = psql(`select gen_random_uuid()`)[0]
    psql(`update private.push_delivery_outbox set state='leased',attempts=1,lease_token='${token}',lease_until=now()+interval '1 minute' where id='${deliveryId}'`)
    const failed = await admin.rpc("fail_push_delivery", { p_delivery_id: deliveryId, p_lease_token: token, p_error_code: "provider_3xx", p_status: 302 })
    expect(failed.data).toBe("terminal")
  })

  // Sign-out removes the server row only on a best-effort basis, so a stale row must be cleaned up by the worker.
  it.each([404, 410])("deactivates a stale subscription and cancels its queued rows when the provider answers %i", async (status) => {
    const subscriptionId = await register(bob)
    const [first, second] = [await addEvent(alice.id), await addEvent(alice.id)]
    const deliveryFor = (eventId: string) =>
      psql(`select d.id from private.push_delivery_outbox d join public.notifications n on n.id=d.notification_id where n.event_id='${eventId}' and d.subscription_id='${subscriptionId}'`)[0]
    const [leasedId, queuedId] = [deliveryFor(first.id), deliveryFor(second.id)]
    const token = psql(`select gen_random_uuid()`)[0]
    psql(`update private.push_delivery_outbox set state='leased',attempts=1,lease_token='${token}',lease_until=now()+interval '1 minute' where id='${leasedId}'`)
    const failed = await admin.rpc("fail_push_delivery", { p_delivery_id: leasedId, p_lease_token: token, p_error_code: "endpoint_gone", p_status: status })
    expect(failed.data).toBe("endpoint_deactivated")
    expect(psql(`select active::text from public.push_subscriptions where id='${subscriptionId}'`)).toEqual(["false"])
    expect(psql(`select state from private.push_delivery_outbox where id in ('${leasedId}','${queuedId}') order by state`)).toEqual(["cancelled", "cancelled"])
  })

  it("terminalizes an expired lease after the eighth claim attempt as lease_expired, not a provider error", async () => {
    const subscriptionId = await register(bob)
    const event = await addEvent(alice.id)
    const deliveryId = psql(`select d.id from private.push_delivery_outbox d join public.notifications n on n.id=d.notification_id where n.event_id='${event.id}' and d.subscription_id='${subscriptionId}'`)[0]
    psql(`update private.push_delivery_outbox set state='leased',attempts=8,lease_token=gen_random_uuid(),lease_until=now()-interval '1 second' where id='${deliveryId}'`)
    const result = await admin.rpc("claim_push_deliveries", { p_limit: 50, p_lease_seconds: 180 })
    expect(result.error).toBeNull()
    expect(psql(`select state || '|' || last_error_code from private.push_delivery_outbox where id='${deliveryId}'`)).toEqual(["terminal|lease_expired"])
  })

  it("keeps the last real provider error when an exhausted pending delivery is terminalized", async () => {
    const subscriptionId = await register(bob)
    const event = await addEvent(alice.id)
    const deliveryId = psql(`select d.id from private.push_delivery_outbox d join public.notifications n on n.id=d.notification_id where n.event_id='${event.id}' and d.subscription_id='${subscriptionId}'`)[0]
    psql(`update private.push_delivery_outbox set state='pending',attempts=8,last_error_code='provider_5xx',next_attempt_at=now()-interval '1 second' where id='${deliveryId}'`)
    expect((await admin.rpc("claim_push_deliveries", { p_limit: 50, p_lease_seconds: 180 })).error).toBeNull()
    expect(psql(`select state || '|' || last_error_code from private.push_delivery_outbox where id='${deliveryId}'`)).toEqual(["terminal|provider_5xx"])
  })

  it("matches SQL quiet-hour next-minute decisions across DST changes", () => {
    for (const now of ["2026-01-01T04:30:32Z", "2026-03-08T06:59:00Z", "2026-11-01T05:59:00Z"]) {
      const expected = nextAllowedPushAt(new Date(now), NY, "22:00", "07:00")!
      const sqlValue = psql(`select private.next_push_allowed_at('${now}', '${NY}', '22:00', '07:00')`)[0]
      expect(new Date(sqlValue).toISOString()).toBe(expected.toISOString())
    }
  })

  it("rejects half-set quiet hours in SQL exactly as TypeScript does", () => {
    expect(() => nextAllowedPushAt(new Date(), NY, "22:00", null)).toThrow("invalid_quiet_hours")
    expect(() => psql(`select private.next_push_allowed_at(now(), '${NY}', '22:00', null)`)).toThrow(/invalid_quiet_hours/)
    expect(psql(`select private.next_push_allowed_at(now(), '${NY}', null, null) is null`)).toEqual(["t"])
  })

  it("returns no network request from the local Cron wrapper when Vault configuration is absent", () => {
    const rowsBefore = psql("select count(*) from net.http_request_queue")[0]
    expect(psql("select private.trigger_push_dispatch() is null")).toEqual(["t"])
    const rowsAfter = psql("select count(*) from net.http_request_queue")[0]
    expect(rowsAfter).toBe(rowsBefore)
  })

  it("gives the Cron dispatch request longer than the Edge worker's 100s claim budget plus one 10s send", () => {
    // Rolled back, so the pg_net worker never sees the queued request and the Vault secrets never persist.
    const result = psql(
      `begin;
       select vault.create_secret('http://127.0.0.1:9/functions/v1/dispatch-push', 'T06_DISPATCH_URL') is not null;
       select vault.create_secret('test-only-worker-secret', 'T06_WORKER_SECRET') is not null;
       select private.trigger_push_dispatch() is not null;
       select q.timeout_milliseconds || ' ' || q.url from net.http_request_queue q order by q.id desc limit 1;
       rollback;`
    )
    expect(result).toEqual(["BEGIN", "t", "t", "t", "120000 http://127.0.0.1:9/functions/v1/dispatch-push", "ROLLBACK"])
  })

  it("rolls back an event, inbox row, and delivery row together", async () => {
    const subscriptionId = await register(alice)
    const eventKey = `push-rollback:${randomUUID()}`
    const result = psql(
      `begin;
       insert into public.activity_events (group_id, actor_id, type, payload, event_key)
         values ('${groupId}', '${bob.id}', 'member_joined', '{}', '${eventKey}');
       rollback;
       select count(*) from public.activity_events where event_key = '${eventKey}';
       select count(*) from public.notifications n join public.activity_events e on e.id = n.event_id where e.event_key = '${eventKey}';
       select count(*) from private.push_delivery_outbox d join public.notifications n on n.id = d.notification_id join public.activity_events e on e.id = n.event_id where e.event_key = '${eventKey}';`
    )
    expect(result).toEqual(["BEGIN", "INSERT 0 1", "ROLLBACK", "0", "0", "0"])
    expect(subscriptionId).toBeTruthy()
  })
})

describe("claim_push_deliveries selection", () => {
  it("terminalizes exhausted rows without letting them use up the claim limit ahead of a fresh delivery", async () => {
    const owner = await signedInUser("push-starve-owner")
    const member = await signedInUser("push-starve-member")
    const group = await rpc<string>(owner, "create_group", { p_name: "Push starvation test" })
    await rpc<string>(member, "join_group", { p_token: await rpc<string>(owner, "create_invite", { p_group_id: group }) })
    const freshSubscription = await register(member)
    const event = await addEvent(owner.id, undefined, group)
    const notificationId = psql(`select id from public.notifications where event_id = '${event.id}' and recipient_id = '${member.id}'`)[0]
    const freshId = psql(`select id from private.push_delivery_outbox where notification_id = '${notificationId}' and subscription_id = '${freshSubscription}'`)[0]
    // 55 exhausted rows on inactive subscriptions, due before the fresh row and before anything other tests left behind.
    const exhaustedIds = psql(
      `with subs as (
         insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_secret, timezone, active)
         select '${member.id}', 'https://fcm.googleapis.com/fcm/send/starve-' || gen_random_uuid(), ${sqlText(KEYS.p256dh)}, ${sqlText(KEYS.auth)}, '${NY}', false
         from generate_series(1, 55) returning id)
       insert into private.push_delivery_outbox (notification_id, subscription_id, attempts, last_error_code, next_attempt_at)
       select '${notificationId}', id, 8, 'provider_5xx', timestamptz '1900-01-01' from subs returning id`,
    ).filter((line) => !line.startsWith("INSERT"))
    expect(exhaustedIds).toHaveLength(55)
    psql(`update private.push_delivery_outbox set next_attempt_at = timestamptz '1900-01-02' where id = '${freshId}'`)
    try {
      const { data, error } = await admin.rpc("claim_push_deliveries", { p_limit: 50, p_lease_seconds: 180 })
      expect(error).toBeNull()
      expect((data as { delivery_id: string }[]).map((row) => row.delivery_id)).toContain(freshId)
      expect(psql(`select state || '|' || count(*) from private.push_delivery_outbox where id in (${exhaustedIds.map((id) => `'${id}'`).join(",")}) group by state`)).toEqual(["terminal|55"])
    } finally {
      // Leave nothing claimable at a 1900 timestamp for later runs.
      psql(`update private.push_delivery_outbox set state = 'cancelled', lease_token = null, lease_until = null where id = '${freshId}'`)
      await Promise.all([owner, member].map((user) => user.client.auth.signOut()))
    }
  })
})

describe("push worker RPCs", () => {
  let owner: TestUser
  let member: TestUser
  let workerGroup: string

  beforeAll(async () => {
    ;[owner, member] = await Promise.all(["push-worker-owner", "push-worker-member"].map(signedInUser))
    const { error } = await admin.from("profiles").update({ handle: "Push\nWorker Owner" }).eq("user_id", owner.id)
    if (error) throw error
    workerGroup = await rpc<string>(owner, "create_group", { p_name: "Push worker test" })
    await rpc<string>(member, "join_group", { p_token: await rpc<string>(owner, "create_invite", { p_group_id: workerGroup }) })
  })
  afterAll(async () => {
    await Promise.all([owner, member].filter(Boolean).map((user) => user.client.auth.signOut()))
  })

  /** One delivery for a fresh device of `member`, leased by this test alone (no global claim). */
  async function leased(attempts = 1, type = "member_joined", payload: Record<string, unknown> = {}) {
    const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`
    const subscriptionId = await register(member, endpoint)
    const event = await addEvent(owner.id, undefined, workerGroup, type, payload)
    const [deliveryId, notificationId, token] = psql(
      `update private.push_delivery_outbox d set state = 'leased', attempts = ${attempts}, lease_token = gen_random_uuid(), lease_until = now() + interval '3 minutes'
       from public.notifications n
       where n.id = d.notification_id and n.event_id = '${event.id}' and d.subscription_id = '${subscriptionId}'
       returning d.id || '|' || d.notification_id || '|' || d.lease_token`,
    )[0].split("|")
    return { deliveryId, notificationId, token, endpoint }
  }
  const row = (id: string) => psql(`select state || '|' || attempts || '|' || coalesce(last_error_code, '-') || '|' || (lease_token is null)::text from private.push_delivery_outbox where id = '${id}'`)[0]
  const prepare = async (id: string, token: string) => {
    const { data, error } = await admin.rpc("prepare_push_delivery", { p_delivery_id: id, p_lease_token: token })
    if (error) throw error
    return data as Record<string, unknown>
  }
  const complete = async (id: string, token: string) => (await admin.rpc("complete_push_delivery", { p_delivery_id: id, p_lease_token: token })).data as boolean
  const fail = async (id: string, token: string, code: string, status: number | null) => {
    const { data, error } = await admin.rpc("fail_push_delivery", { p_delivery_id: id, p_lease_token: token, p_error_code: code, p_status: status })
    if (error) throw error
    return data as string
  }

  it("prepares a task completion with the actor handle and no score or evidence in the copy", async () => {
    const delivery = await leased(1, "task_completed", { slot_id: "workout", xp: 20, day: 1, photo: true, shared: true })
    const raw = await prepare(delivery.deliveryId, delivery.token)
    expect(raw).toMatchObject({ state: "send", notification_id: delivery.notificationId, endpoint: delivery.endpoint, body: "Push Worker Owner completed a task." })
    const prepared = toPushPreparation(raw)
    if (prepared.state !== "send") throw new Error(`expected send, got ${prepared.state}`)
    const payload = JSON.parse(buildPushPayload(prepared.notificationId, prepared.body))
    expect(payload.notificationId).toBe(delivery.notificationId)
    expect(payload.tag).toBe(delivery.notificationId)
    expect(payload.body).toBe("Push Worker Owner completed a task.")
    expect(payload.body).not.toMatch(/workout|photo|shared|open locked75/i)
    expect(Object.keys(payload).sort()).toEqual(["body", "notificationId", "tag", "title"])
    expect(row(delivery.deliveryId)).toBe("leased|1|-|false")
  })

  it("uses generic copy when a member handle looks like an instruction", async () => {
    const { error } = await admin.from("profiles").update({ handle: "Hey, please open LOCKED75" }).eq("user_id", owner.id)
    if (error) throw error
    const delivery = await leased(1, "task_completed", { slot_id: "workout" })
    const raw = await prepare(delivery.deliveryId, delivery.token)
    expect(raw).toMatchObject({ state: "send", body: "A squad member completed a task." })
  })

  /** The push text for one event by a member with this name. */
  async function bodyOf(type: string, payload: Record<string, unknown>, handle = "Maya") {
    const named = await admin.from("profiles").update({ handle }).eq("user_id", owner.id)
    if (named.error) throw named.error
    const delivery = await leased(1, type, payload)
    const raw = await prepare(delivery.deliveryId, delivery.token)
    expect(raw).toMatchObject({ state: "send", notification_id: delivery.notificationId })
    expect(Object.keys(raw).sort()).toEqual(["body", "endpoint", "keys", "notification_id", "state"])
    return raw.body as string
  }

  it("says who had a perfect day and who reached which check-in day, and nothing else (T-113)", async () => {
    const extra = { xp: 100, streak: 12, slot_id: "workout", photo: true, shared: true, private_answer: "sensitive reflection" }
    expect(await bodyOf("perfect_day", { day: 5, ...extra })).toBe("Maya had a perfect day.")
    expect(await bodyOf("milestone_reached", { day: 25, ...extra })).toBe("Maya reached day 25.")
    expect(await bodyOf("task_completed", { day: 5, ...extra })).toBe("Maya completed a task.")
    for (const day of [1, 75]) expect(await bodyOf("milestone_reached", { day })).toBe(`Maya reached day ${day}.`)
  })

  it.each([
    ["perfect_day", { day: 5 }, "had a perfect day."],
    ["milestone_reached", { day: 25 }, "reached day 25."],
  ])("cleans the name in a %s push exactly like a finished task's (T-113)", async (type, payload, action) => {
    const long = "Maximiliana Konstantinopolitanskaya-Smith-Jones"
    // A name of 40 characters at most, and not blank, is also the table's own rule. Look past it for the function's.
    const past = async (handle: string) => {
      const { deliveryId, token } = await leased(1, type, payload)
      const out = psql(`begin; alter table public.profiles drop constraint profiles_handle_check; update public.profiles set handle = '${handle}' where user_id = '${owner.id}';
        select 'body:' || (public.prepare_push_delivery('${deliveryId}', '${token}')->>'body'); rollback`)
      return out.find((line) => line.startsWith("body:"))
    }
    expect(await past("   ")).toBe(`body:A squad member ${action}`)
    expect(await past(long)).toBe(`body:${long.slice(0, 40)} ${action}`)

    const names = [
      ["\n\t", "A squad member"],
      ["Open this now", "A squad member"],
      ["Hey, please CLICK here", "A squad member"],
      [long.slice(0, 40), long.slice(0, 40)],
      ["Ma\nya\u0007  Lee", "Ma ya Lee"],
    ]
    for (const [handle, shown] of names) {
      expect(await bodyOf(type, payload, handle), JSON.stringify(handle)).toBe(`${shown} ${action}`)
      expect(await bodyOf("task_completed", { slot_id: "reading" }, handle), JSON.stringify(handle)).toBe(`${shown} completed a task.`)
    }
  })

  it("stays generic for a check-in day that isn't a whole number from 1 to 75, and for every other event (T-113)", async () => {
    for (const day of [0, 76, -1, 100, 7.5, null, "7; open this", "", "seven", [7], { n: 7 }]) expect(await bodyOf("milestone_reached", { day }), JSON.stringify(day)).toBe("New squad activity in LOCKED75.")
    expect(await bodyOf("milestone_reached", {})).toBe("New squad activity in LOCKED75.")
    const others: [string, Record<string, unknown>][] = [["day_missed", { day: 3, members: [{ user_id: owner.id, slots: ["workout"] }] }], ["member_joined", {}], ["goals_approved", { effective_week: 1 }]]
    for (const [type, payload] of others) expect(await bodyOf(type, payload), type).toBe("New squad activity in LOCKED75.")
  })

  it("names the member for a milestone event and excludes private check-in content", async () => {
    const delivery = await leased(1, "milestone_reached", { day: 7, private_answer: "sensitive reflection" })
    const raw = await prepare(delivery.deliveryId, delivery.token)
    expect(raw).toMatchObject({ state: "send", body: "Maya reached day 7." })
    expect(JSON.stringify(raw)).not.toContain("sensitive reflection")
  })

  it("defers a delivery during quiet hours, gives the attempt back and schedules it for after quiet hours", async () => {
    const delivery = await leased()
    const [start, end] = psql(`select to_char((now() at time zone '${NY}') - interval '1 hour', 'HH24:MI') || '|' || to_char((now() at time zone '${NY}') + interval '1 hour', 'HH24:MI')`)[0].split("|")
    await rpc(member, "save_notification_preferences", { p_enabled: true, p_paused: false, p_quiet_start: start, p_quiet_end: end, p_timezone: NY })
    try {
      expect(await prepare(delivery.deliveryId, delivery.token)).toMatchObject({ state: "defer" })
      expect(row(delivery.deliveryId)).toBe("pending|0|-|true")
      expect(psql(`select (next_attempt_at > now() + interval '30 minutes')::text from private.push_delivery_outbox where id = '${delivery.deliveryId}'`)).toEqual(["true"])
    } finally {
      await rpc(member, "save_notification_preferences", { p_enabled: true, p_paused: false, p_quiet_start: null, p_quiet_end: null, p_timezone: NY })
    }
  })

  it("cancels instead of sending once the inbox notification has been read", async () => {
    const delivery = await leased()
    psql(`update public.notifications set read_at = now() where id = '${delivery.notificationId}'`)
    expect(await prepare(delivery.deliveryId, delivery.token)).toEqual({ state: "cancel" })
    expect(row(delivery.deliveryId)).toBe("cancelled|1|-|true")
  })

  it("completes only with the current, unexpired lease", async () => {
    const delivery = await leased()
    expect(await complete(delivery.deliveryId, randomUUID())).toBe(false)
    expect(row(delivery.deliveryId)).toBe("leased|1|-|false")
    expect(await complete(delivery.deliveryId, delivery.token)).toBe(true)
    expect(row(delivery.deliveryId)).toBe("sent|1|-|true")
    expect(psql(`select (sent_at is not null)::text from private.push_delivery_outbox where id = '${delivery.deliveryId}'`)).toEqual(["true"])
    expect(await complete(delivery.deliveryId, delivery.token)).toBe(false)

    const expired = await leased()
    psql(`update private.push_delivery_outbox set lease_until = now() - interval '1 second' where id = '${expired.deliveryId}'`)
    expect(await complete(expired.deliveryId, expired.token)).toBe(false)
    expect(await prepare(expired.deliveryId, expired.token)).toEqual({ state: "lease_lost" })
    expect(row(expired.deliveryId)).toBe("leased|1|-|false")
  })

  it.each([
    [1, 5],
    [4, 40],
  ])("retries a retryable failure after attempt %i with a %is backoff plus bounded jitter", async (attempts, base) => {
    const delivery = await leased(attempts)
    expect(await fail(delivery.deliveryId, delivery.token, "provider_5xx", 503)).toBe("retry_scheduled")
    expect(row(delivery.deliveryId)).toBe(`pending|${attempts}|provider_5xx|true`)
    const delay = Number(psql(`select extract(epoch from next_attempt_at - now()) from private.push_delivery_outbox where id = '${delivery.deliveryId}'`)[0])
    expect(delay).toBeGreaterThan(base - 2)
    expect(delay).toBeLessThanOrEqual(base + Math.min(30, base))
  })

  it("retries 408 and 429 but makes other 4xx answers and the eighth attempt terminal", async () => {
    for (const [code, status] of [["provider_timeout", 408], ["provider_rate_limited", 429]] as const) {
      const delivery = await leased()
      expect(await fail(delivery.deliveryId, delivery.token, code, status), code).toBe("retry_scheduled")
    }
    const badRequest = await leased()
    expect(await fail(badRequest.deliveryId, badRequest.token, "provider_4xx", 400)).toBe("terminal")
    expect(row(badRequest.deliveryId)).toBe("terminal|1|provider_4xx|true")
    const exhausted = await leased(8)
    expect(await fail(exhausted.deliveryId, exhausted.token, "provider_5xx", 503)).toBe("terminal")
    expect(row(exhausted.deliveryId)).toBe("terminal|8|provider_5xx|true")
  })

  it("ignores a failure report from a stale or expired lease and rejects unknown error codes", async () => {
    const delivery = await leased()
    expect(await fail(delivery.deliveryId, randomUUID(), "provider_5xx", 503)).toBe("lease_lost")
    expect(row(delivery.deliveryId)).toBe("leased|1|-|false")
    await expect(fail(delivery.deliveryId, delivery.token, "made_up", 500)).rejects.toMatchObject({ message: "invalid_error_code" })
    psql(`update private.push_delivery_outbox set lease_until = now() - interval '1 second' where id = '${delivery.deliveryId}'`)
    expect(await fail(delivery.deliveryId, delivery.token, "provider_5xx", 503)).toBe("lease_lost")
    expect(row(delivery.deliveryId)).toBe("leased|1|-|false")
  })
})
