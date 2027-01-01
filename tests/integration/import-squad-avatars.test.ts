import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import sharp from "sharp"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { admin, signedInUser, type TestUser } from "./supabase"

/** scripts/import-squad-avatars.mjs, run as a command against the local stack with generated pictures. */
const folder = mkdtempSync(join(tmpdir(), "squad-set-"))
let owner: TestUser, member: TestUser, squad: string

const run = (args: string[], env: Record<string, string> = {}) => {
  const { status, stdout, stderr } = spawnSync("node", ["scripts/import-squad-avatars.mjs", ...args], { encoding: "utf8", env: { ...process.env, ...env } })
  return { status, out: stdout, err: stderr }
}
const list = (entries: unknown) => writeFileSync(join(folder, "squad-set.json"), JSON.stringify(entries))
const pictures = async () => (await admin.from("avatar_pictures").select("name, object_path, stored_at, added_by").eq("group_id", squad).order("name")).data!

beforeAll(async () => {
  ;[owner, member] = await Promise.all(["import-owner", "import-member"].map(signedInUser))
  const created = await owner.client.rpc("create_group", { p_name: "Import squad" })
  squad = created.data
  await admin.from("group_members").insert({ group_id: squad, user_id: member.id })
  for (const [file, color] of [["one.webp", "teal"], ["two.webp", "coral"]]) {
    await sharp({ create: { width: 600, height: 500, channels: 3, background: color } }).webp().withExif({ IFD0: { Copyright: "someone" } }).toFile(join(folder, file))
  }
  writeFileSync(join(folder, "fake.webp"), "not a picture")
})
afterAll(() => rmSync(folder, { recursive: true }))

describe("import-squad-avatars", () => {
  it("adds each picture like an admin's upload, once, however often it runs", async () => {
    list([{ file: "one.webp", name: "One" }, { file: "two.webp", name: "Two" }])
    const first = run([folder, squad])
    expect(first.out).toMatch(/^Target: local stack \(http:\/\/127\.0\.0\.1/)
    expect(first.out).toMatch(/2 of 2 are in the set\.\n$/)
    expect(first.status).toBe(0)
    const stored = await pictures()
    expect(stored).toMatchObject([{ name: "One", added_by: owner.id }, { name: "Two", added_by: owner.id }])
    for (const { object_path, stored_at } of stored) {
      expect(stored_at).not.toBeNull()
      const file = (await admin.storage.from("avatars").download(object_path)).data!
      const kept = await sharp(Buffer.from(await file.arrayBuffer())).metadata()
      expect([kept.format, kept.width, kept.height, kept.exif]).toEqual(["jpeg", 512, 512, undefined])
    }
    const again = run([folder, squad])
    expect([again.status, again.out.match(/already there/g)?.length]).toEqual([0, 2])
    expect(await pictures()).toEqual(stored)

    // Removed in the app, then imported again: it comes back, and the old file's cleanup can't take the new one with it.
    const { data } = await admin.from("avatar_pictures").select("id").eq("group_id", squad).eq("name", "One").single()
    expect((await owner.client.rpc("remove_avatar_picture", { p_id: data!.id })).error).toBeNull()
    expect(run([folder, squad]).status).toBe(0)
    const back = (await pictures()).find((p) => p.name === "One")!
    expect(back.object_path).not.toBe(stored[0].object_path)
    expect((await member.client.rpc("set_avatar", { p_avatar: data!.id })).error).toBeNull()
  })

  it("reports what it couldn't load, by position, and still loads the rest", async () => {
    const before = await pictures()
    list([{ file: "fake.webp", name: "Fake" }, { file: "../../etc/hosts", name: "Outside" }, { file: "one.webp", name: "" }, { file: "two.webp", name: "Two" }])
    const result = run([folder, squad])
    expect(result.status).toBe(1)
    expect(result.out).toMatch(/1 of 4: FAILED[^]*2 of 4: FAILED[^]*3 of 4: FAILED[^]*4 of 4: already there\n1 of 4 are in the set\./)
    expect(await pictures()).toEqual(before)
  })

  it("never goes to a hosted project by accident", async () => {
    list([])
    const elsewhere = { SUPABASE_URL: "https://project.example.test", SUPABASE_SECRET_KEY: "not-a-key" }
    expect(run([folder, squad], elsewhere).out).toMatch(/^Target: local stack \(http:\/\/127\.0\.0\.1/) // the environment alone changes nothing
    const wrong = run([folder, squad, "--hosted=other.example.test"], elsewhere)
    expect([wrong.status, wrong.err]).toEqual([1, "SUPABASE_URL is project.example.test, not other.example.test. Nothing was changed.\n"])
    expect(run([folder, squad, "--hosted=project.example.test"], { SUPABASE_URL: "", SUPABASE_SECRET_KEY: "" }).status).toBe(1)
    expect(run([folder, "not-a-squad"]).status).toBe(1)
  })
})
