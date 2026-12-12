import { createHash } from "node:crypto"

import { beforeAll, describe, expect, it } from "vitest"

import { admin, anonClient, psql, signedInUser, type TestUser } from "./supabase"

/**
 * T-002: who can see and change groups, memberships, invites and profiles, proven with real signed-in users against
 * the local stack (D-016). alice creates the group; bob and dave join by invite; carol is always an outsider.
 * Run with `npm run db:start` then `npm run test:db`. Each run uses fresh users, so runs don't interfere.
 */
const sha256 = (token: string) => createHash("sha256").update(token).digest("hex")

let alice: TestUser, bob: TestUser, carol: TestUser, dave: TestUser
let groupId: string
let bobsToken: string

async function createInvite(user: TestUser, options: { p_max_uses?: number } = {}) {
  const { data, error } = await user.client.rpc("create_invite", { p_group_id: groupId, ...options })
  if (error) throw error
  return data as string
}

beforeAll(async () => {
  ;[alice, bob, carol, dave] = await Promise.all(["alice", "bob", "carol", "dave"].map(signedInUser))
  const { data, error } = await alice.client.rpc("create_group", { p_name: "Test squad" })
  if (error) throw error
  groupId = data as string
})

describe("groups and memberships", () => {
  it("1. makes the creator admin, and an outsider sees no groups, members, invites or other profiles", async () => {
    const mine = await alice.client.from("group_members").select("role").eq("group_id", groupId).eq("user_id", alice.id)
    expect(mine.data).toEqual([{ role: "admin" }])

    expect((await carol.client.from("groups").select("id")).data).toEqual([])
    expect((await carol.client.from("group_members").select("user_id")).data).toEqual([])
    expect((await carol.client.from("group_invites").select("id")).data).toEqual([])
    expect((await carol.client.from("profiles").select("user_id")).data).toEqual([{ user_id: carol.id }])
  })

  it("2. lets bob join by invite, then see the group and both members, while carol still sees nothing", async () => {
    bobsToken = await createInvite(alice)
    const joined = await bob.client.rpc("join_group", { p_token: bobsToken })
    expect(joined.error).toBeNull()
    expect(joined.data).toBe(groupId)

    expect((await bob.client.from("groups").select("name")).data).toEqual([{ name: "Test squad" }])
    const members = await bob.client.from("group_members").select("user_id, role").eq("group_id", groupId).order("role")
    expect(members.data).toEqual([
      { user_id: alice.id, role: "admin" },
      { user_id: bob.id, role: "member" },
    ])
    expect((await carol.client.from("groups").select("id")).data).toEqual([])
  })

  it("shows invites to the group's admin only, not to members or outsiders (review T-002 R3)", async () => {
    // An invite exists by now (case 2), so an empty result below means "hidden", not "nothing there".
    const forAdmin = await alice.client.from("group_invites").select("id, max_uses, use_count").eq("group_id", groupId)
    expect(forAdmin.error).toBeNull()
    expect(forAdmin.data!.length).toBeGreaterThan(0)
    expect((await bob.client.from("group_invites").select("id")).data).toEqual([])
    expect((await carol.client.from("group_invites").select("id")).data).toEqual([])
  })

  it("stores only a hash of the invite token, never the token", async () => {
    const stored = await admin.from("group_invites").select("token_hash").eq("token_hash", sha256(bobsToken))
    expect(stored.data).toHaveLength(1)
    expect((await admin.from("group_invites").select("id").eq("token_hash", bobsToken)).data).toEqual([])
    // Even the group's admin can't read the hash through the API (column privilege).
    expect((await alice.client.from("group_invites").select("token_hash")).error).not.toBeNull()
  })
})

describe("invites that must not work", () => {
  async function expectInvalid(user: TestUser, token: string) {
    const { data, error } = await user.client.rpc("join_group", { p_token: token })
    expect(data).toBeNull()
    expect(error?.message).toBe("invite_invalid") // the same answer whatever is wrong
  }

  it("3. rejects unknown, revoked, expired and used-up invites with the same error", async () => {
    await expectInvalid(carol, "not-a-real-token")

    const revoked = await createInvite(alice)
    const { data: row } = await admin.from("group_invites").select("id").eq("token_hash", sha256(revoked)).single()
    expect((await alice.client.rpc("revoke_invite", { p_invite_id: row!.id })).error).toBeNull()
    await expectInvalid(carol, revoked)

    const expired = await createInvite(alice)
    await admin.from("group_invites").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("token_hash", sha256(expired))
    await expectInvalid(carol, expired)

    const singleUse = await createInvite(alice, { p_max_uses: 1 })
    expect((await dave.client.rpc("join_group", { p_token: singleUse })).data).toBe(groupId)
    await expectInvalid(carol, singleUse)

    expect((await carol.client.from("groups").select("id")).data).toEqual([])
  })

  it("4. lets an existing member reuse an invite without using it up", async () => {
    const before = await admin.from("group_invites").select("use_count").eq("token_hash", sha256(bobsToken)).single()
    expect((await bob.client.rpc("join_group", { p_token: bobsToken })).data).toBe(groupId)
    const after = await admin.from("group_invites").select("use_count").eq("token_hash", sha256(bobsToken)).single()
    expect(after.data!.use_count).toBe(before.data!.use_count)
  })
})

describe("concurrent joins (review T-002 R1)", () => {
  it("joins once and uses one invite when the same person joins through two invites at the same moment", async () => {
    // Several fresh users, each firing two joins at once, so the race actually happens at least once.
    for (let round = 0; round < 5; round++) {
      const frank = await signedInUser("frank")
      const [first, second] = [await createInvite(alice), await createInvite(alice)]
      const results = await Promise.all([first, second].map((p_token) => frank.client.rpc("join_group", { p_token })))
      for (const { data, error } of results) {
        expect(error).toBeNull()
        expect(data).toBe(groupId)
      }
      const memberships = await admin.from("group_members").select("user_id").eq("group_id", groupId).eq("user_id", frank.id)
      expect(memberships.data).toHaveLength(1)
      const uses = await admin.from("group_invites").select("use_count").in("token_hash", [sha256(first), sha256(second)])
      expect(uses.data!.reduce((sum, row) => sum + row.use_count, 0)).toBe(1)
    }
  })
})

describe("forged writes", () => {
  it("5. denies direct writes, self-promotion, non-admin invites and signed-out joins", async () => {
    const insert = await bob.client.from("group_members").insert({ group_id: groupId, user_id: carol.id, role: "admin" })
    expect(insert.error).not.toBeNull()

    const promote = await bob.client.from("group_members").update({ role: "admin" }).eq("group_id", groupId).eq("user_id", bob.id)
    expect(promote.error).not.toBeNull()
    const bobsRole = await admin.from("group_members").select("role").eq("group_id", groupId).eq("user_id", bob.id).single()
    expect(bobsRole.data!.role).toBe("member")

    expect((await bob.client.from("groups").update({ name: "Hijacked" }).eq("id", groupId)).error).not.toBeNull()
    expect((await alice.client.from("group_invites").insert({ group_id: groupId, token_hash: "x", created_by: alice.id, expires_at: new Date().toISOString(), max_uses: 1 })).error).not.toBeNull()

    expect((await bob.client.rpc("create_invite", { p_group_id: groupId })).error?.message).toBe("forbidden")
    expect((await carol.client.rpc("create_invite", { p_group_id: groupId })).error?.message).toBe("forbidden")

    const signedOut = await anonClient().rpc("join_group", { p_token: bobsToken })
    expect(signedOut.data).toBeNull()
    expect(signedOut.error).not.toBeNull()

    const name = await admin.from("groups").select("name").eq("id", groupId).single()
    expect(name.data!.name).toBe("Test squad")
  })

  it("leaves signed-in users only reads (plus their handle) and signed-out visitors nothing (final review F1)", () => {
    // RLS only filters SELECT/INSERT/UPDATE/DELETE. TRUNCATE, TRIGGER and REFERENCES bypass it, so the client roles must
    // not hold them at all. The API can't show privileges, so this asks Postgres directly.
    const tables = "'profiles', 'groups', 'group_members', 'group_invites'"
    const roles = "grantee in ('anon', 'authenticated')"
    const tableGrants = psql(
      `select grantee || ' ' || table_name || ' ' || privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and table_name in (${tables}) and ${roles} order by 1`
    )
    // group_invites is read through column grants (no token_hash), so it has no table-level SELECT.
    expect(tableGrants).toEqual(["authenticated group_members SELECT", "authenticated groups SELECT", "authenticated profiles SELECT"])
    const columnWrites = psql(
      `select grantee || ' ' || table_name || '.' || column_name || ' ' || privilege_type from information_schema.column_privileges
       where table_schema = 'public' and table_name in (${tables}) and ${roles} and privilege_type <> 'SELECT' order by 1`
    )
    expect(columnWrites).toEqual(["authenticated profiles.handle UPDATE"])
  })
})

describe("profiles", () => {
  it("6. shows a profile to co-members only, and lets each user change only their own handle", async () => {
    expect((await bob.client.from("profiles").select("user_id").eq("user_id", alice.id)).data).toEqual([{ user_id: alice.id }])
    expect((await carol.client.from("profiles").select("user_id").eq("user_id", alice.id)).data).toEqual([])

    const own = await bob.client.from("profiles").update({ handle: "Bob" }).eq("user_id", bob.id).select("handle")
    expect(own.data).toEqual([{ handle: "Bob" }])
    const others = await bob.client.from("profiles").update({ handle: "Not Alice" }).eq("user_id", alice.id).select("handle")
    expect(others.data).toEqual([]) // RLS hides alice's row from the update
    expect((await bob.client.from("profiles").update({ user_id: carol.id }).eq("user_id", bob.id)).error).not.toBeNull()
  })
})

describe("removed members", () => {
  // Owner skipped the exercise (2026-12-12); written by Claude.
  it("7. a removed member loses access to the group, like an outsider", async () => {
    const grace = await signedInUser("grace")
    expect((await grace.client.rpc("join_group", { p_token: await createInvite(alice) })).data).toBe(groupId)

    const reads = async () => ({
      groups: (await grace.client.from("groups").select("id")).data,
      members: (await grace.client.from("group_members").select("user_id").eq("group_id", groupId)).data,
      alicesProfile: (await grace.client.from("profiles").select("user_id").eq("user_id", alice.id)).data,
    })
    const before = await reads() // real access first, so the empty results below mean "revoked", not "never had it"
    expect(before.groups).toEqual([{ id: groupId }])
    expect(before.members!.length).toBeGreaterThan(1)
    expect(before.alicesProfile).toEqual([{ user_id: alice.id }])

    // An admin-side change (service role), not something grace's own app could do.
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", groupId).eq("user_id", grace.id)

    expect(await reads()).toEqual({ groups: [], members: [], alicesProfile: [] })
  })

  it("8. a removed member can't rejoin with an invite", async () => {
    const eve = await signedInUser("eve")
    const token = await createInvite(alice)
    expect((await eve.client.rpc("join_group", { p_token: token })).data).toBe(groupId)
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", groupId).eq("user_id", eve.id)

    const again = await eve.client.rpc("join_group", { p_token: token })
    expect(again.error?.message).toBe("invite_invalid")
  })
})
