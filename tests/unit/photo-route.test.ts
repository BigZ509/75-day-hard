import sharp from "sharp"
import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * GET /api/photo with its smaller copies (T-110, step 2). The stand-in database answers like proof_photos RLS: a row comes
 * back only if this viewer may see the photo. The stand-in storage records every read, so a test can prove that a refused
 * viewer never causes one.
 */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const pathOf = (n: number) => `challenge/${id(1)}/user/${id(2)}/${id(n)}.jpg`
const TASK = pathOf(10)
const CHECKIN = pathOf(11)

let viewer: string | null
let visible: Record<string, { kind: "task" | "checkin" }>
let lookupError: { message: string } | null
let files: Map<string, Buffer>
let reads: string[]
let writes: string[]
let later: Promise<unknown>[]
let failWrites = false

vi.mock("next/server", async (load) => ({ ...(await load<typeof import("next/server")>()), after: (task: () => unknown) => void later.push(Promise.resolve().then(task)) }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: viewer ? { id: viewer } : null } }) },
    from: () => ({
      select: () => ({
        eq: (_: string, path: string) => ({
          maybeSingle: async () => ({ data: viewer && !lookupError ? (visible[path] ?? null) : null, error: lookupError }),
        }),
      }),
    }),
  }),
}))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: {
      from: () => ({
        download: async (path: string) => {
          reads.push(path)
          const file = files.get(path)
          return file ? { data: new Blob([new Uint8Array(file)]), error: null } : { data: null, error: { message: "not found" } }
        },
        upload: async (path: string, body: Buffer) => {
          if (failWrites) return { error: { message: "storage down" } }
          writes.push(path)
          files.set(path, body)
          return { error: null }
        },
      }),
    },
  }),
}))

const { GET } = await import("@/app/api/photo/route")
const { copyPath, copyTag } = await import("@/lib/proof/copies")

const ask = (path: string, size?: string, tag?: string) =>
  GET(new Request(`http://localhost/api/photo?path=${encodeURIComponent(path)}${size ? `&size=${size}` : ""}`, tag ? { headers: { "if-none-match": tag } } : undefined))
const bytes = async (response: Response) => Buffer.from(await response.arrayBuffer())
const picture = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#7aa" } }).withExif({ IFD0: { Copyright: "secret place" } }).jpeg().toBuffer()

beforeEach(async () => {
  viewer = "friend"
  visible = { [TASK]: { kind: "task" }, [CHECKIN]: { kind: "checkin" } }
  lookupError = null
  files = new Map([
    [TASK, await picture(1536, 2048)],
    [CHECKIN, await picture(1536, 2048)],
  ])
  reads = []
  writes = []
  later = []
  failWrites = false
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

describe("who gets an answer", () => {
  for (const size of [undefined, "small", "medium"]) {
    const label = size ?? "the original"
    it(`refuses ${label} to someone who may not see the photo, also when they name its tag`, async () => {
      visible = {}
      for (const tag of [undefined, copyTag(TASK, "small"), copyTag(TASK, "medium"), "*"]) {
        const response = await ask(TASK, size, tag)
        expect([response.status, response.headers.get("cache-control"), response.headers.get("etag")]).toEqual([404, "private, no-store", null])
        expect((await bytes(response)).length).toBe(0)
      }
      expect(reads, "storage reads for a refused viewer").toEqual([])
    })

    it(`refuses ${label} to a signed-out visitor, also with a matching tag`, async () => {
      viewer = null
      const response = await ask(TASK, size, copyTag(TASK, "small"))
      expect([response.status, response.headers.get("cache-control")]).toEqual([401, "private, no-store"])
      expect(reads).toEqual([])
    })

    it(`returns 503 for ${label} when the proof_photos lookup fails, without reading storage`, async () => {
      lookupError = { message: "database timeout" }
      const response = await ask(TASK, size, copyTag(TASK, "small"))
      expect([response.status, response.headers.get("cache-control"), response.headers.get("x-content-type-options"), response.headers.get("etag")]).toEqual([
        503,
        "private, no-store",
        "nosniff",
        null,
      ])
      expect((await bytes(response)).length).toBe(0)
      expect(reads).toEqual([])
    })
  }

  it("stops saying 'still the same' the moment the photo is unshared, and answers again when it is shared", async () => {
    const tag = (await ask(TASK, "small")).headers.get("etag")!
    expect((await ask(TASK, "small", tag)).status).toBe(304)
    visible = {}
    expect((await ask(TASK, "small", tag)).status).toBe(404)
    visible = { [TASK]: { kind: "task" } }
    expect((await ask(TASK, "small", tag)).status).toBe(304)
  })

  it("never serves a copy by its own name, even when it exists and the viewer may see the photo", async () => {
    await ask(TASK, "small")
    await Promise.all(later)
    const copy = copyPath(TASK, "small")
    expect(files.has(copy)).toBe(true)
    visible[copy] = { kind: "task" } // even if a record for it ever appeared
    for (const name of [copy, copy.replace("small", "medium"), `${TASK}/../${copy.split("/").at(-1)}`, TASK.replace(".jpg", ".png")]) {
      expect((await ask(name)).status, name).toBe(404)
      expect((await ask(name, "small")).status, name).toBe(404)
    }
  })

  it("knows only two sizes and refuses duplicate size parameters", async () => {
    for (const size of ["large", "SMALL", "small-v1", "../x"]) expect((await ask(TASK, encodeURIComponent(size))).status, size).toBe(404)
    expect((await GET(new Request(`http://localhost/api/photo?path=${encodeURIComponent(TASK)}&size=`))).status).toBe(404)
    expect((await GET(new Request(`http://localhost/api/photo?path=${encodeURIComponent(TASK)}&size=small&size=large`))).status).toBe(404)
  })
})

describe("what is sent", () => {
  it("sends the original as before: whole, and never kept", async () => {
    const response = await ask(TASK)
    expect([response.status, response.headers.get("content-type"), response.headers.get("cache-control"), response.headers.get("etag")]).toEqual([200, "image/jpeg", "private, no-store", null])
    expect((await bytes(response)).equals(files.get(TASK)!)).toBe(true)
  })

  it("makes a missing copy on the first view, keeps it, and reads only that from then on", async () => {
    const first = await ask(TASK, "small")
    expect([first.status, first.headers.get("content-type"), first.headers.get("cache-control"), first.headers.get("vary"), first.headers.get("etag")]).toEqual([
      200, "image/jpeg", "private, no-cache", "Cookie", copyTag(TASK, "small"),
    ])
    const small = await bytes(first)
    expect(await sharp(small).metadata()).toMatchObject({ format: "jpeg", width: 320, height: 320 })
    await Promise.all(later)
    expect(writes).toEqual([copyPath(TASK, "small")])

    reads = []
    const second = await ask(TASK, "small")
    expect((await bytes(second)).equals(small)).toBe(true)
    expect(reads).toEqual([copyPath(TASK, "small")])
    expect(second.headers.get("cache-control")).toBe("private, no-cache")
  })

  it("answers a browser that still has the copy without touching storage", async () => {
    const tag = copyTag(TASK, "medium")
    for (const header of [tag, `W/${tag}`, `"other", ${tag}`]) {
      const response = await ask(TASK, "medium", header)
      expect([response.status, response.headers.get("etag"), response.headers.get("cache-control"), response.headers.get("vary")]).toEqual([304, tag, "private, no-cache", "Cookie"])
    }
    expect(reads).toEqual([])
    expect((await ask(TASK, "medium", copyTag(TASK, "small"))).status).toBe(200) // another size is another picture
    expect((await ask(TASK, "medium", "*")).status).toBe(200)
  })

  it("falls back to the original, not kept, when a copy can't be made", async () => {
    files.set(TASK, Buffer.from("not really a photo"))
    const response = await ask(TASK, "small")
    expect([response.status, response.headers.get("cache-control"), response.headers.get("etag")]).toEqual([200, "private, no-store", null])
    expect((await bytes(response)).toString()).toBe("not really a photo")
    expect(writes).toEqual([])
  })

  it("still shows the copy when it can't be kept", async () => {
    failWrites = true
    expect((await ask(TASK, "small")).status).toBe(200)
    await expect(Promise.resolve(Promise.all(later))).resolves.toBeDefined()
  })

  it("never makes or keeps a copy of a check-in photo, whatever size is asked for", async () => {
    for (const size of ["small", "medium"]) {
      const response = await ask(CHECKIN, size, copyTag(CHECKIN, "small"))
      expect([response.status, response.headers.get("cache-control"), response.headers.get("etag")]).toEqual([200, "private, no-store", null])
      expect((await bytes(response)).equals(files.get(CHECKIN)!)).toBe(true)
    }
    await Promise.all(later)
    expect(writes).toEqual([])
    expect(reads.every((path) => path === CHECKIN)).toBe(true)
  })
})
