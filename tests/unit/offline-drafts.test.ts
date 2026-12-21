import "fake-indexeddb/auto"

import { randomUUID } from "node:crypto"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createTaskDraftStore, type TaskDraft, type TaskDraftStore } from "@/features/offline/drafts"

let store: TaskDraftStore & { close: () => void }

const makeDraft = (overrides: Partial<TaskDraft> = {}): TaskDraft => ({
  userId: "user-a",
  taskId: "task-a",
  evidenceKind: "journal_or_photo",
  idempotencyKey: randomUUID(),
  fields: { note: "Lunch" },
  photoShared: false,
  localCreatedAt: 1_800_000_000_000,
  status: "draft",
  retryCount: 0,
  ...overrides,
})

beforeEach(() => {
  store = createTaskDraftStore(`offline-drafts-test-${randomUUID()}`)
})

afterEach(() => {
  store.close()
  vi.restoreAllMocks()
})

describe("per-user task drafts", () => {
  it("stores accepted partial evidence fields for each task kind", async () => {
    const cases: TaskDraft[] = [
      makeDraft({ evidenceKind: "book_title", fields: { book_title: "Atomic Habits", quantity: "10 pages", summary: "Small steps" } }),
      makeDraft({ evidenceKind: "counter_or_confirmation", fields: { count: "4" } }),
      makeDraft({ evidenceKind: "written_response", fields: { text: "A short reflection" } }),
      makeDraft({ evidenceKind: "journal_or_photo", fields: { note: "Prepared lunch" } }),
      makeDraft({ evidenceKind: "configured_artifact_or_log", fields: { minutes: "30", note: "Practice" } }),
      makeDraft({ evidenceKind: "photo", fields: {}, photoShared: true }),
    ]

    for (const [index, draft] of cases.entries()) {
      const taskDraft = { ...draft, taskId: `task-${index}` }
      await expect(store.put(taskDraft)).resolves.toMatchObject(taskDraft)
    }
  })

  it("rejects privileged fields and evidence fields from another task kind", async () => {
    await expect(store.put(makeDraft({ fields: { note: "Lunch", xp: 99 } as TaskDraft["fields"] }))).rejects.toThrow("invalid_draft")
    await expect(store.put(makeDraft({ fields: { note: "Lunch", signed_url: "https://private.test" } as TaskDraft["fields"] }))).rejects.toThrow("invalid_draft")
    await expect(store.put(makeDraft({ fields: { minutes: "30" } }))).rejects.toThrow("invalid_draft")
    await expect(store.put(makeDraft({ fields: { note: "Lunch", idempotency_key: randomUUID() } as TaskDraft["fields"] }))).rejects.toThrow("invalid_draft")
  })

  it("keeps the per-photo sharing choice for nutrition photos and accepts only compressed JPEG blobs", async () => {
    const jpeg = new Blob(["jpeg bytes"], { type: "image/jpeg" })
    await expect(store.put(makeDraft({ fields: {}, photo: jpeg }))).resolves.toMatchObject({ photoShared: false })
    await expect(store.put(makeDraft({ fields: {}, photo: jpeg, photoShared: true }))).resolves.toMatchObject({ photoShared: true })
    await expect(store.put(makeDraft({ fields: {}, photo: jpeg, uploadIntentId: randomUUID() }))).resolves.toMatchObject({ uploadIntentId: expect.any(String) })
    await expect(store.put(makeDraft({ uploadIntentId: randomUUID() }))).rejects.toThrow("invalid_draft")
    await expect(store.put(makeDraft({ fields: {}, photo: new Blob(["png"], { type: "image/png" }) }))).rejects.toThrow("invalid_draft")
    await expect(store.put(makeDraft({ evidenceKind: "written_response", fields: { text: "Done" }, photoShared: true }))).rejects.toThrow("invalid_draft")
  })

  it("isolates users and tasks and preserves one idempotency key per task", async () => {
    const first = makeDraft()
    await store.put(first)
    await store.put(makeDraft({ fields: { note: "Edited lunch" }, idempotencyKey: randomUUID() }))
    await store.put(makeDraft({ userId: "user-b", fields: { note: "Other person" } }))
    await store.put(makeDraft({ taskId: "task-b", fields: { note: "Another task" } }))

    expect((await store.get("user-a", "task-a"))?.idempotencyKey).toBe(first.idempotencyKey)
    expect(await store.listForUser("user-a")).toHaveLength(2)
    expect(await store.listForUser("user-b")).toHaveLength(1)
    await store.clearForUser("user-a")
    expect(await store.listForUser("user-a")).toEqual([])
    expect(await store.listForUser("user-b")).toHaveLength(1)
  })

  it("claims a pending retry atomically and permits only recoverable state transitions", async () => {
    const draft = makeDraft({ status: "pending" })
    await store.put(draft)
    const [first, second] = await Promise.all([
      store.claimPending(draft.userId, draft.taskId, "tab-a"),
      store.claimPending(draft.userId, draft.taskId, "tab-b"),
    ])
    expect([first, second].filter(Boolean)).toHaveLength(1)
    const claimed = first ?? second!
    expect(claimed).toMatchObject({ status: "retrying", retryCount: 1, idempotencyKey: draft.idempotencyKey })
    await expect(store.put({ ...claimed, status: "failed", lastError: "network_failed" })).resolves.toMatchObject({ status: "failed" })
    await expect(store.put({ ...claimed, status: "pending", lastError: "server response with private details" })).rejects.toThrow("invalid_draft")
    await expect(store.put({ ...claimed, status: "retrying" })).rejects.toThrow("invalid_status_transition")
  })

  it("recovers a retry claim after its owner session disappears while preserving the idempotency key", async () => {
    const initialTime = 1_900_000_000_000
    const now = vi.spyOn(Date, "now").mockReturnValue(initialTime)
    const draft = makeDraft({ status: "pending" })
    await store.put(draft)
    const claimed = await store.claimPending(draft.userId, draft.taskId, "first-tab")
    expect(claimed).toMatchObject({ status: "retrying", retryOwnerId: "first-tab", retryStartedAt: initialTime })
    await expect(store.claimPending(draft.userId, draft.taskId, "other-tab")).resolves.toBeNull()

    now.mockReturnValue(initialTime + 60_001)
    const recovered = await store.claimPending(draft.userId, draft.taskId, "other-tab")
    expect(recovered).toMatchObject({
      status: "retrying",
      retryCount: 2,
      retryOwnerId: "other-tab",
      retryStartedAt: initialTime + 60_001,
      idempotencyKey: draft.idempotencyKey,
    })
  })

  it("renews an active claim only for its owning session", async () => {
    const initialTime = 1_900_000_000_000
    const now = vi.spyOn(Date, "now").mockReturnValue(initialTime)
    const draft = makeDraft({ status: "pending" })
    await store.put(draft)
    await store.claimPending(draft.userId, draft.taskId, "owner-tab")
    now.mockReturnValue(initialTime + 20_000)

    await expect(store.renewRetryLease(draft.userId, draft.taskId, "other-tab")).resolves.toBe(false)
    await expect(store.renewRetryLease(draft.userId, draft.taskId, "owner-tab")).resolves.toBe(true)
    await expect(store.get(draft.userId, draft.taskId)).resolves.toMatchObject({ retryStartedAt: initialTime + 20_000 })
  })
})
