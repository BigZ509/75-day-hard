import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"

import type { SupabaseClient } from "@supabase/supabase-js"
import sharp from "sharp"
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { AVATAR_CHARACTERS, MAX_AVATAR_UPLOAD_BYTES } from "@/lib/avatars"

import { localStack } from "../support/local-stack"
import { admin, anonClient, psql, signedInUser, type TestUser } from "./supabase"

/**
 * T-111, through the real routes, actions, database and storage; only the session cookie is replaced by a chosen viewer.
 * Squad one: alice (admin), bob, leaver. Squad two: erin (admin), bob. carol is in neither. All images are generated.
 */
let viewer: SupabaseClient
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => viewer }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
const stack = localStack()
process.env.NEXT_PUBLIC_SUPABASE_URL = stack.url
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = stack.publicKey
process.env.SUPABASE_SECRET_KEY = stack.secretKey
const { GET, POST } = await import("@/app/api/avatar/route")
const { chooseAvatar, dismissAvatarNotice, removePicture, renameSquadPicture } = await import("@/features/avatars/actions")
const { deleteUnusedAvatarFiles } = await import("@/features/avatars/files")
const { getAvatarChoices, getAvatars, getSquadAvatars } = await import("@/features/avatars/queries")

let alice: TestUser, bob: TestUser, leaver: TestUser, erin: TestUser, carol: TestUser
let one: string, two: string

const as = async <T>(user: { client: SupabaseClient }, run: () => Promise<T>): Promise<T> => {
  viewer = user.client
  return run()
}
const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}
const picture = (color: string) => sharp({ create: { width: 700, height: 700, channels: 3, background: color } }).jpeg().toBuffer()
/** Like the browser does it. Requests by different people never overlap in these tests, because the viewer is shared. */
async function upload(user: TestUser, image: Buffer | string = "tomato", squad?: { id: string; name: string }, type = "image/jpeg") {
  const bytes = typeof image === "string" ? await picture(image) : image
  viewer = user.client
  const form = new FormData()
  form.set("file", new File([new Uint8Array(bytes)], "avatar.jpg", { type }))
  if (squad) {
    form.set("squadId", squad.id)
    form.set("name", squad.name)
  }
  const response = await POST(new Request("http://localhost/api/avatar", { method: "POST", body: form }))
  return { status: response.status, ...((await response.json()) as { avatar?: string; error?: string }) }
}
const added = async (user: TestUser, ...rest: [image?: Buffer | string, squad?: { id: string; name: string }]) => {
  const result = await upload(user, ...rest)
  expect(result).toMatchObject({ status: 200 })
  return result.avatar!
}
const get = (user: { client: SupabaseClient }, id: string) => as(user, () => GET(new Request(`http://localhost/api/avatar?id=${encodeURIComponent(id)}`)))
const see = async (user: { client: SupabaseClient }, id: string) => (await get(user, id)).status
const shownTo = async (user: TestUser, member: TestUser) => (await getAvatars(user.client, [member.id])).get(member.id)
const pathOf = async (id: string) => (await admin.from("avatar_pictures").select("object_path").eq("id", id).maybeSingle()).data?.object_path as string | undefined
const files = async (folder: string) => ((await admin.storage.from("avatars").list(folder)).data ?? []).map((f) => `${folder}/${f.name}`)
const noticeOf = async (user: TestUser) => (await getAvatarChoices(user.client, user.id)).notice
/** Tests upload more in a minute than a person may in an hour. */
const forgetAttempts = () => psql(`delete from private.avatar_upload_attempts where user_id in ('${[alice, bob, leaver, erin, carol].map((u) => u.id).join("','")}')`)

beforeAll(async () => {
  ;[alice, bob, leaver, erin, carol] = await Promise.all(["av-alice", "av-bob", "av-leaver", "av-erin", "av-carol"].map(signedInUser))
  one = await rpc(alice, "create_group", { p_name: "Avatars one" })
  two = await rpc(erin, "create_group", { p_name: "Avatars two" })
  const tokens = [await rpc(alice, "create_invite", { p_group_id: one }), await rpc(erin, "create_invite", { p_group_id: two })]
  for (const [user, token] of [[bob, tokens[0]], [leaver, tokens[0]], [bob, tokens[1]]] as const) await rpc(user, "join_group", { p_token: token })
})
beforeEach(() => void forgetAttempts())

describe("choosing an avatar", () => {
  it("changes only the member's own, shows it to squad mates and not to outsiders, and goes back to the initial", async () => {
    expect(await as(bob, () => chooseAvatar("night-owl"))).toEqual({ ok: true })
    expect(await shownTo(alice, bob)).toEqual({ avatar: "night-owl", uploaded: false })
    expect((await shownTo(alice, alice))?.avatar).toBeNull()
    expect(await shownTo(carol, bob)).toBeUndefined()
    expect(await as(bob, () => chooseAvatar(null))).toEqual({ ok: true })
    expect(await shownTo(alice, bob)).toEqual({ avatar: null, uploaded: false })
  })

  it("refuses unknown and badly formed ids, a direct write and signed-out visitors", async () => {
    for (const bad of ["not-in-the-set", "", "Night Owl", "../x", "a".repeat(33)]) expect(await as(bob, () => chooseAvatar(bad)), bad).toEqual({ ok: false, error: "invalid_avatar" })
    for (const bad of ["", "Night Owl", "../x", "a".repeat(33), "a\nb"]) expect((await bob.client.rpc("set_avatar", { p_avatar: bad })).error?.message, bad).toBe("invalid_avatar")
    for (const target of [bob, alice]) {
      for (const change of [{ avatar: "hype" }, { avatar_picture_id: randomUUID() }]) {
        expect((await bob.client.from("profiles").update(change).eq("user_id", target.id)).error?.code).toBe("42501")
      }
    }
    expect(await as({ client: anonClient() }, () => chooseAvatar("hype"))).toEqual({ ok: false, error: "not_authenticated" })
    expect((await anonClient().rpc("set_avatar", { p_avatar: "hype" })).error?.code).toBe("42501")
  })

  it("shows the initial for an id this version doesn't know, and needs no migration for a new one", async () => {
    await rpc(bob, "set_avatar", { p_avatar: "retired-one" })
    expect((await getAvatarChoices(bob.client, bob.id)).current.avatar).toBeNull()
    for (const { id } of AVATAR_CHARACTERS) await rpc(bob, "set_avatar", { p_avatar: id })
  })

  it("creates no event, notification or XP", async () => {
    const counts = () => psql(`select (select count(*) from public.activity_events where group_id in ('${one}','${two}')), (select count(*) from public.notifications n join public.activity_events e on e.id = n.event_id where e.group_id in ('${one}','${two}')), (select count(*) from public.point_ledger where user_id = '${bob.id}')`)
    const before = counts()
    await as(bob, () => chooseAvatar("hype"))
    await added(bob)
    expect(counts()).toEqual(before)
  })
})

describe("uploading a picture", () => {
  it("keeps a 512px JPEG without metadata, whatever was sent", async () => {
    const original = readFileSync("tests/fixtures/workout-with-exif.jpg")
    expect((await sharp(original).metadata()).exif).toBeDefined()
    const id = await added(bob, original)
    const response = await get(bob, id)
    expect([response.headers.get("content-type"), response.headers.get("cache-control"), response.headers.get("x-content-type-options")]).toEqual(["image/jpeg", "private, no-store", "nosniff"])
    const kept = await sharp(Buffer.from(await response.arrayBuffer())).metadata()
    expect(kept).toMatchObject({ format: "jpeg", width: 512, height: 512 })
    expect([kept.exif, kept.iptc, kept.xmp, kept.icc]).toEqual([undefined, undefined, undefined, undefined])
    const png = await sharp({ create: { width: 90, height: 60, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer()
    expect(await sharp(Buffer.from(await (await get(bob, await added(bob, png))).arrayBuffer())).metadata()).toMatchObject({ format: "jpeg", width: 512, height: 512 })
  })

  it("refuses anything that isn't a real picture or is too big, and keeps the avatar the member has", async () => {
    const id = await added(bob)
    const refused = [
      [readFileSync("tests/fixtures/not-an-image.jpg"), 400, "not_an_image"],
      [Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' width='9' height='9'><script>alert(1)</script></svg>"), 400, "not_an_image"],
      [Buffer.from("<html><script>alert(1)</script></html>"), 400, "not_an_image"],
      [(await picture("red")).subarray(0, 300), 400, "not_an_image"], // cut off
      [Buffer.alloc(0), 400, undefined],
      [Buffer.concat([await picture("red"), Buffer.alloc(MAX_AVATAR_UPLOAD_BYTES)]), 413, "too_large"],
      [await sharp({ create: { width: 9000, height: 9000, channels: 3, background: "red" } }).png().toBuffer(), 400, "not_an_image"], // few bytes, too many pixels
    ] as const
    for (const [file, status, error] of refused) {
      const result = await upload(bob, file)
      expect(result.status).toBeGreaterThanOrEqual(400)
      if (error) expect([result.status, result.error]).toEqual([status, error])
      expect((await shownTo(alice, bob))?.avatar).toBe(id)
    }
    expect(await see(alice, id)).toBe(200)
    expect((await upload({ ...bob, client: anonClient() })).status).toBe(401)
  })

  it("is visible to the member and current squad mates only, by any address, old or guessed", async () => {
    await rpc(alice, "set_avatar", { p_avatar: null })
    const id = await added(leaver)
    expect([await see(leaver, id), await see(alice, id), await see(bob, id)]).toEqual([200, 200, 200])
    expect([await see(erin, id), await see(carol, id)]).toEqual([404, 404]) // erin is an admin, of another squad
    expect(await see({ client: anonClient() }, id)).toBe(401)
    for (const guess of [randomUUID(), "", "x", `${id}'`, (await pathOf(id))!]) expect(await see(bob, guess), guess).toBe(404)
    expect((await getAvatars(alice.client, [leaver.id])).get(leaver.id)).toEqual({ avatar: id, uploaded: true })

    // A removed member loses the others' pictures, and they lose theirs. Their own stays theirs.
    const bobs = await added(bob)
    expect(await see(leaver, bobs)).toBe(200)
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", one).eq("user_id", leaver.id)
    expect([await see(leaver, bobs), await see(alice, id), await see(bob, id), await see(leaver, id)]).toEqual([404, 404, 404, 200])
    await admin.from("group_members").update({ status: "active" }).eq("group_id", one).eq("user_id", leaver.id)
  })

  it("gives no client the bucket, the storage path, or a way to write records", async () => {
    const id = await added(bob)
    const path = (await pathOf(id))!
    for (const u of [bob, alice, carol, { client: anonClient() }]) {
      const bucket = u.client.storage.from("avatars")
      expect((await bucket.download(path)).error).not.toBeNull()
      expect((await bucket.createSignedUrl(path, 60)).error).not.toBeNull()
      expect((await bucket.upload(`member/${bob.id}/${randomUUID()}.jpg`, await picture("red"), { contentType: "image/jpeg" })).error).not.toBeNull()
      expect((await fetch(bucket.getPublicUrl(path).data.publicUrl)).ok).toBe(false)
      expect((await u.client.from("avatar_pictures").select("object_path")).error?.code).toBe("42501")
      expect((await u.client.from("avatar_pictures").insert({ owner_id: bob.id, object_path: "x" })).error?.code).toBe("42501")
      expect((await u.client.from("avatar_pictures").delete().eq("id", id)).error?.code).toBe("42501")
      expect((await u.client.rpc("finish_avatar_upload", { p_id: id, p_path: path })).error?.code).toBe("42501")
      expect((await u.client.rpc("list_avatar_files_to_delete")).error?.code).toBe("42501")
    }
    expect(await see(bob, id)).toBe(200)
  })

  it("deletes the old picture and its file on a new upload, a built-in choice and the initial", async () => {
    const first = await added(bob, "red")
    const second = await added(bob, "blue")
    expect([await see(bob, first), await see(alice, first), await see(alice, second)]).toEqual([404, 404, 200])
    expect(await files(`member/${bob.id}`)).toEqual([await pathOf(second)])
    await as(bob, () => chooseAvatar("hype"))
    expect([await see(bob, second), await files(`member/${bob.id}`)]).toEqual([404, []])
    const third = await added(bob)
    expect(await as(bob, () => chooseAvatar(third))).toEqual({ ok: true }) // saving again without a change keeps it
    expect(await see(alice, third)).toBe(200)
    await as(bob, () => chooseAvatar(null))
    expect([await see(bob, third), await files(`member/${bob.id}`)]).toEqual([404, []])
    expect((await bob.client.rpc("set_avatar", { p_avatar: third })).error?.message).toBe("forbidden") // an old address can't be chosen
  })

  it("keeps exactly one of two uploads sent at once, and leaves no file behind", async () => {
    const results = await Promise.all([upload(bob, "red"), upload(bob, "blue")])
    const stored = results.filter((r) => r.status === 200)
    expect(results.filter((r) => r.status !== 200).map((r) => r.error)).toEqual(stored.length === 1 ? ["superseded"] : [])
    const current = (await shownTo(alice, bob))!.avatar!
    expect(stored.map((r) => r.avatar)).toContain(current)
    const { data } = await admin.from("avatar_pictures").select("id").eq("owner_id", bob.id).not("stored_at", "is", null)
    expect(data).toEqual([{ id: current }])
    await deleteUnusedAvatarFiles()
    expect(await files(`member/${bob.id}`)).toEqual([await pathOf(current)])
  })

  it("never lets a slow upload undo a newer choice, and shows nobody an unfinished one", async () => {
    const slow = (await rpc(bob, "create_avatar_upload", {})) as { id: string; path: string }
    await admin.storage.from("avatars").upload(slow.path, await picture("red"), { contentType: "image/jpeg" })
    expect([await see(bob, slow.id), await see(alice, slow.id)]).toEqual([404, 404])
    expect((await bob.client.rpc("set_avatar", { p_avatar: slow.id })).error?.message).toBe("forbidden")
    await as(bob, () => chooseAvatar("cactus"))
    expect((await admin.rpc("finish_avatar_upload", { p_id: slow.id, p_path: slow.path })).data).toBe("superseded")
    expect((await shownTo(alice, bob))?.avatar).toBe("cactus")
    await deleteUnusedAvatarFiles()
    expect(await files(`member/${bob.id}`)).toEqual([])
  })

  it("cleans up an upload that never finished", async () => {
    const lost = (await rpc(bob, "create_avatar_upload", {})) as { id: string; path: string }
    await admin.storage.from("avatars").upload(lost.path, await picture("red"), { contentType: "image/jpeg" })
    await admin.from("avatar_pictures").update({ created_at: new Date(Date.now() - 16 * 60_000).toISOString() }).eq("id", lost.id)
    const next = await added(alice) // anyone's next upload
    expect([await pathOf(lost.id), await files(`member/${bob.id}`)]).toEqual([undefined, []])
    // Its route finishing after all changes nothing either.
    await admin.storage.from("avatars").upload(lost.path, await picture("red"), { contentType: "image/jpeg" })
    expect((await admin.rpc("finish_avatar_upload", { p_id: lost.id, p_path: lost.path })).data).toBe("superseded")
    await deleteUnusedAvatarFiles()
    expect([await files(`member/${bob.id}`), await see(alice, next)]).toEqual([[], 200])
  })

  it("answers 404 when the file is gone, so screens fall back to the initial", async () => {
    const id = await added(bob)
    await admin.storage.from("avatars").remove([(await pathOf(id))!])
    expect(await see(alice, id)).toBe(404)
    expect((await shownTo(alice, bob))?.avatar).toBe(id)
    await as(bob, () => chooseAvatar(null))
  })

  it("allows ten tries an hour per member, also when they are sent together or refused", async () => {
    const junk = readFileSync("tests/fixtures/not-an-image.jpg")
    const results = await Promise.all(Array.from({ length: 12 }, () => upload(carol, junk)))
    expect(results.map((r) => r.status).sort()).toEqual([...Array(10).fill(400), 429, 429])
    expect(await upload(carol)).toEqual({ status: 429, error: "rate_limited" })
    expect((await upload(bob)).status).toBe(200) // others aren't affected
    psql(`update private.avatar_upload_attempts set created_at = now() - interval '61 minutes' where user_id = '${carol.id}'`)
    expect((await upload(carol)).status).toBe(200)
  })
})

describe("removing a member's picture", () => {
  it("is for an admin of a squad the member is in now, and tells the member", async () => {
    const id = await added(leaver)
    for (const u of [bob, erin, carol]) expect(await as(u, () => removePicture(id))).toEqual({ ok: false, error: "forbidden" })
    expect((await anonClient().rpc("remove_avatar_picture", { p_id: id })).error?.code).toBe("42501")
    expect(await see(alice, id)).toBe(200)
    expect(await files(`member/${leaver.id}`)).toEqual([await pathOf(id)])
    expect(await as(alice, () => removePicture(id))).toEqual({ ok: true })
    expect([await see(leaver, id), await see(alice, id), await files(`member/${leaver.id}`)]).toEqual([404, 404, []])
    expect((await shownTo(bob, leaver))?.avatar).toBeNull()
    expect([await noticeOf(leaver), await noticeOf(bob)]).toEqual(["picture_removed", null])
    expect((await alice.client.from("avatar_notices").select("user_id")).data).toEqual([]) // only the member reads it
    await as(leaver, () => dismissAvatarNotice())
    expect(await noticeOf(leaver)).toBeNull()
  })

  it("can't reach a former member's picture, a newer picture, or a built-in avatar", async () => {
    const old = await added(leaver)
    const newer = await added(leaver, "blue")
    expect(await as(alice, () => removePicture(old))).toEqual({ ok: false, error: "forbidden" })
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", one).eq("user_id", leaver.id)
    expect(await as(alice, () => removePicture(newer))).toEqual({ ok: false, error: "forbidden" })
    await admin.from("group_members").update({ status: "active" }).eq("group_id", one).eq("user_id", leaver.id)
    expect(await see(leaver, newer)).toBe(200)
    expect(await as(alice, () => removePicture("hype"))).toEqual({ ok: false, error: "forbidden" })
  })

  it("clears the note as soon as the member chooses again", async () => {
    const id = await added(leaver)
    expect(await as(alice, () => removePicture(id))).toEqual({ ok: true })
    expect(await noticeOf(leaver)).toBe("picture_removed")
    await as(leaver, () => chooseAvatar("cactus"))
    expect(await noticeOf(leaver)).toBeNull()
  })
})

describe("a squad's own set", () => {
  const setOf = async (user: TestUser, squad: string) => ((await getAvatarChoices(user.client, user.id)).squadPictures[squad] ?? []).map((p) => p.name)

  it("takes pictures from that squad's admin only, and shows them to its active members only", async () => {
    for (const u of [bob, erin, carol]) {
      expect(await upload(u, "red", { id: one, name: "Nope" })).toEqual({ status: 403, error: "forbidden" })
      // Refused before any image work, not only when finishing.
      expect((await u.client.rpc("create_avatar_upload", { p_group_id: one, p_name: "Nope" })).error?.message).toBe("forbidden")
    }
    for (const name of ["", "   ", "x".repeat(41)]) expect((await upload(alice, "red", { id: one, name })).error).toBe("invalid_name")
    const before = (await shownTo(bob, alice))?.avatar
    const id = await added(alice, "gold", { id: one, name: "  Gold   disc " })
    expect((await shownTo(bob, alice))?.avatar).toBe(before) // adding isn't choosing
    expect([await setOf(alice, one), await setOf(bob, one), await setOf(erin, one), await setOf(carol, one)]).toEqual([["Gold disc"], ["Gold disc"], [], []])
    expect([await see(alice, id), await see(bob, id), await see(erin, id), await see(carol, id)]).toEqual([200, 200, 404, 404])

    expect(await as(bob, () => chooseAvatar(id))).toEqual({ ok: true })
    for (const u of [erin, carol]) expect(await as(u, () => chooseAvatar(id))).toEqual({ ok: false, error: "forbidden" })
    // bob is also in squad two: his mates there see his initial, not the picture or its name.
    expect([(await shownTo(alice, bob))?.avatar, (await shownTo(erin, bob))?.avatar]).toEqual([id, null])
    expect(await shownTo(alice, bob)).toEqual({ avatar: id, uploaded: false })
  })

  it("lets only that squad's admin rename and remove; everyone using it goes back to the initial and is told", async () => {
    const id = await added(alice, "teal", { id: one, name: "Teal" })
    await as(bob, () => chooseAvatar(id))
    await as(alice, () => chooseAvatar(id))
    for (const u of [bob, erin, carol]) {
      expect(await as(u, () => renameSquadPicture(id, "Hacked"))).toEqual({ ok: false, error: "forbidden" })
      expect(await as(u, () => removePicture(id))).toEqual({ ok: false, error: "forbidden" })
    }
    expect(await as(alice, () => renameSquadPicture(id, "Deep teal"))).toEqual({ ok: true })
    expect(await as(alice, () => renameSquadPicture(id, " "))).toEqual({ ok: false, error: "invalid_name" })
    expect(await setOf(bob, one)).toContain("Deep teal")
    const path = await pathOf(id)
    expect(await as(alice, () => removePicture(id))).toEqual({ ok: true })
    expect([(await shownTo(alice, bob))?.avatar, (await shownTo(bob, alice))?.avatar, await see(bob, id)]).toEqual([null, null, 404])
    expect([await noticeOf(bob), await noticeOf(alice)]).toEqual(["squad_picture_removed", null])
    expect(await files(`squad/${one}`)).not.toContain(path)
  })

  it("stays with the squad: someone who leaves can't see, choose or go on wearing its pictures", async () => {
    const id = await added(alice, "navy", { id: one, name: "Navy" })
    await as(leaver, () => chooseAvatar(id))
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", one).eq("user_id", leaver.id)
    expect([await see(leaver, id), await setOf(leaver, one), (await shownTo(leaver, leaver))?.avatar]).toEqual([404, [], null])
    expect(await as(leaver, () => chooseAvatar(id))).toEqual({ ok: false, error: "forbidden" })
    expect(await see(alice, id)).toBe(200)
    await admin.from("group_members").update({ status: "active" }).eq("group_id", one).eq("user_id", leaver.id)
    expect((await shownTo(alice, leaver))?.avatar).toBeNull() // back in the squad, but not wearing it by surprise
  })

  it("isn't changed by someone who stopped being an admin during the upload, and has a limit", async () => {
    const slot = (await rpc(erin, "create_avatar_upload", { p_group_id: two, p_name: "Late" })) as { id: string; path: string }
    await admin.from("group_members").update({ role: "member" }).eq("group_id", two).eq("user_id", erin.id)
    expect((await admin.rpc("finish_avatar_upload", { p_id: slot.id, p_path: slot.path })).data).toBe("forbidden")
    await admin.from("group_members").update({ role: "admin" }).eq("group_id", two).eq("user_id", erin.id)
    expect(await setOf(erin, two)).toEqual([])
    psql(`insert into public.avatar_pictures (group_id, name, object_path, stored_at) select '${two}', 'n' || i, 'test/' || gen_random_uuid(), now() from generate_series(1, 40) i`)
    expect(await upload(erin, "red", { id: two, name: "One too many" })).toEqual({ status: 409, error: "set_full" })
  })
})

describe("a squad's screens", () => {
  it("get the avatars of its current members, and none for someone who left but shares another squad", async () => {
    await as(bob, () => chooseAvatar("hype"))
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", two).eq("user_id", bob.id)
    await admin.from("group_members").insert({ group_id: two, user_id: alice.id })
    const roster = await getSquadAvatars(alice.client, { members: [{ userId: alice.id }, { userId: erin.id }] }) // squad two, as alice sees it
    expect([...roster.keys()].sort()).toEqual([alice.id, erin.id].sort())
    expect((await getSquadAvatars(alice.client, { members: [{ userId: alice.id }, { userId: bob.id }] })).get(bob.id)?.avatar).toBe("hype")
    await admin.from("group_members").delete().eq("group_id", two).eq("user_id", alice.id)
    await admin.from("group_members").update({ status: "active" }).eq("group_id", two).eq("user_id", bob.id)
  })
})

describe("comments", () => {
  it("carry the author's avatar as this viewer may see it, and nothing for a former member", async () => {
    const eventId = psql(`insert into public.activity_events (group_id, actor_id, type, payload, event_key) values ('${one}', '${alice.id}', 'task_completed', '{}', 'avatar-test:${randomUUID()}') returning id`)[0]
    const comment = async (u: TestUser) => ((await rpc(u, "post_feed_comment", { p_event_id: eventId, p_request_id: randomUUID(), p_body: "Nice" })) as { comment: { author_avatar: string | null } }).comment.author_avatar
    const uploaded = await added(leaver)
    await as(bob, () => chooseAvatar("hype"))
    expect([await comment(leaver), await comment(bob)]).toEqual([uploaded, "hype"])
    const listed = async () => ((await rpc(alice, "list_feed_comments", { p_event_id: eventId })) as { author_name: string; author_avatar: string | null }[]).map((c) => c.author_avatar)
    expect(await listed()).toEqual(["hype", uploaded])
    expect((await carol.client.rpc("list_feed_comments", { p_event_id: eventId })).error?.message).toBe("forbidden")
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", one).in("user_id", [leaver.id, bob.id])
    expect(await listed()).toEqual([null, null])
    await admin.from("group_members").update({ status: "active" }).eq("group_id", one).in("user_id", [leaver.id, bob.id])
  })
})
