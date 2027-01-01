// Loads a folder of pictures into one squad's private avatar set (T-111 criterion 18), as if the squad's admin had uploaded
// each one: the same checks and re-encoding, the same private storage, the same records.
//
//   node scripts/import-squad-avatars.mjs <folder> <squad id>
//
// The folder holds squad-set.json: [{ "file": "picture.webp", "name": "Name shown in the picker" }, ...]. Running it again
// adds only what is missing. It uses the local stack. Production needs --hosted=<project host> plus SUPABASE_URL and
// SUPABASE_SECRET_KEY in the environment, and is the owner's step.
import { execFileSync } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { readFileSync, realpathSync } from "node:fs"
import { registerHooks } from "node:module"
import { join, sep } from "node:path"

import { createClient } from "@supabase/supabase-js"

// The app's own image code, so there is one set of checks. Node reads TypeScript; only the app's "@/" paths need help.
registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
})
const { processAvatarImage } = await import("../lib/avatars-image.ts")
const { isPictureId, isPictureName, MAX_AVATAR_UPLOAD_BYTES, normalizePictureName } = await import("../lib/avatars.ts")

const SET_LIMIT = 40 // as in create_avatar_upload
const stop = (message) => {
  console.error(message)
  process.exit(1)
}

const args = process.argv.slice(2)
const hosted = args.find((arg) => arg.startsWith("--hosted="))?.slice("--hosted=".length)
const [folder, squadId, ...rest] = args.filter((arg) => !arg.startsWith("--hosted="))
if (!folder || !isPictureId(squadId ?? "") || rest.length > 0) stop("Usage: node scripts/import-squad-avatars.mjs <folder> <squad id> [--hosted=<project host>]")

const { url, key } = target()
console.log(`Target: ${hosted ? "HOSTED project" : "local stack"} (${url})`)
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const ask = async (what, query) => {
  const { data, error } = await query
  if (error) throw new Error(`${what}: ${error.message}`)
  return data
}

const squad = await ask("squad", admin.from("groups").select("name").eq("id", squadId).maybeSingle())
if (!squad) stop("There is no squad with that id here.")
const [owner] = await ask("admin", admin.from("group_members").select("user_id").eq("group_id", squadId).eq("role", "admin").eq("status", "active").order("joined_at").limit(1))
if (!owner) stop("That squad has no active admin.")

const root = realpathSync(folder)
const entries = JSON.parse(readFileSync(join(root, "squad-set.json"), "utf8"))
if (!Array.isArray(entries)) stop("squad-set.json must be a list.")
console.log(`Squad: ${squad.name}, ${entries.length} pictures in the folder`)

let ready = 0
for (const [index, entry] of entries.entries()) {
  const label = `${index + 1} of ${entries.length}`
  try {
    console.log(`${label}: ${await load(entry)}`)
    ready++
  } catch (error) {
    console.log(`${label}: FAILED, ${error.message}`)
  }
}
console.log(`${ready} of ${entries.length} are in the set.`)
process.exit(ready === entries.length ? 0 : 1)

async function load(entry) {
  const name = normalizePictureName(String(entry?.name ?? ""))
  if (!isPictureName(name)) throw new Error("its name must have 1 to 40 characters")
  const file = realpathSync(join(root, String(entry?.file ?? "")))
  if (!file.startsWith(root + sep)) throw new Error("its file is outside the folder")
  const original = readFileSync(file)
  if (original.byteLength > MAX_AVATAR_UPLOAD_BYTES) throw new Error("its file is too large")

  // The id comes from the squad and the file, so the same picture can't be added twice, also after it was renamed in the app.
  const hash = createHash("sha256").update(squadId).update(original).digest("hex")
  const id = [hash.slice(0, 8), hash.slice(8, 12), `8${hash.slice(13, 16)}`, `8${hash.slice(17, 20)}`, hash.slice(20, 32)].join("-")
  const existing = await ask("record", admin.from("avatar_pictures").select("stored_at").eq("id", id).maybeSingle())
  if (existing?.stored_at) return "already there"
  if (existing) await ask("unfinished import", admin.from("avatar_pictures").delete().eq("id", id))

  const { count, error } = await admin.from("avatar_pictures").select("id", { count: "exact", head: true }).eq("group_id", squadId)
  if (error) throw new Error(error.message)
  if (count >= SET_LIMIT) throw new Error(`the set already has ${SET_LIMIT} pictures`)
  const image = await processAvatarImage(original)
  const path = `squad/${squadId}/${randomUUID()}.jpg`
  await ask("record", admin.from("avatar_pictures").insert({ id, group_id: squadId, added_by: owner.user_id, name, object_path: path }))
  await ask("file", admin.storage.from("avatars").upload(path, image, { contentType: "image/jpeg", upsert: false }))
  const result = await ask("finish", admin.rpc("finish_avatar_upload", { p_id: id, p_path: path }))
  if (result !== "stored") throw new Error(`the database refused it (${result})`)
  return "added"
}

function target() {
  const loopback = (address) => ["127.0.0.1", "localhost", "[::1]"].includes(new URL(address).hostname)
  if (hosted) {
    const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env
    if (!url || !key) stop("--hosted needs SUPABASE_URL and SUPABASE_SECRET_KEY in the environment.")
    if (new URL(url).host !== hosted) stop(`SUPABASE_URL is ${new URL(url).host}, not ${hosted}. Nothing was changed.`)
    return { url, key }
  }
  const out = execFileSync("npx", ["supabase", "status", "--output-format", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
  const status = JSON.parse(out)
  const env = status.env && typeof status.env === "object" ? status.env : status
  const url = env.API_URL ?? ""
  const key = env.SECRET_KEY || env.SERVICE_ROLE_KEY
  if (!url || !key || !loopback(url)) stop("The local Supabase stack isn't running. Start it with `npm run db:start`.")
  return { url, key }
}
