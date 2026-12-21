import { OfflineDraftDatabase, OFFLINE_DATABASE_NAME } from "./database"

export type TaskEvidenceKind =
  | "book_title"
  | "counter_or_confirmation"
  | "written_response"
  | "journal_or_photo"
  | "configured_artifact_or_log"
  | "photo"

export type DraftStatus = "draft" | "pending" | "retrying" | "failed"
export type DraftFields = Record<string, string | number | boolean>

export interface TaskDraft {
  userId: string
  taskId: string
  evidenceKind: TaskEvidenceKind
  idempotencyKey: string
  uploadIntentId?: string
  fields: DraftFields
  photo?: Blob
  photoShared: boolean
  localCreatedAt: number
  status: DraftStatus
  retryCount: number
  retryStartedAt?: number
  retryOwnerId?: string
  lastError?: string
}

export interface TaskDraftStore {
  get(userId: string, taskId: string): Promise<TaskDraft | null>
  put(draft: TaskDraft): Promise<TaskDraft>
  listForUser(userId: string): Promise<TaskDraft[]>
  claimPending(userId: string, taskId: string, retryOwnerId: string): Promise<TaskDraft | null>
  renewRetryLease(userId: string, taskId: string, retryOwnerId: string): Promise<boolean>
  remove(userId: string, taskId: string): Promise<void>
  clearForUser(userId: string): Promise<void>
}

let browserStore: (TaskDraftStore & { close: () => void }) | null = null

export function getBrowserTaskDraftStore(): TaskDraftStore {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") throw new Error("offline_storage_unavailable")
  browserStore ??= createTaskDraftStore()
  return browserStore
}

const allowedFields: Record<TaskEvidenceKind, Readonly<Record<string, "string" | "number" | "boolean" | "string_or_number">>> = {
  book_title: { book_title: "string", quantity: "string", summary: "string" },
  counter_or_confirmation: { count: "string_or_number", confirmed: "boolean" },
  written_response: { text: "string" },
  journal_or_photo: { note: "string" },
  configured_artifact_or_log: { minutes: "string_or_number", note: "string" },
  photo: {},
}

const validStatuses: readonly DraftStatus[] = ["draft", "pending", "retrying", "failed"]
const allowedTransitions: Record<DraftStatus, readonly DraftStatus[]> = {
  draft: ["draft", "pending", "failed"],
  pending: ["pending", "retrying", "failed"],
  retrying: ["pending", "retrying", "failed"],
  failed: ["failed", "draft", "pending"],
}
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const safeErrorPattern = /^[a-z][a-z0-9_]{0,63}$/
const maxLocalPhotoBytes = 10 * 1024 * 1024
const retryLeaseMs = 60_000
const draftKeys = new Set([
  "userId",
  "taskId",
  "evidenceKind",
  "idempotencyKey",
  "uploadIntentId",
  "fields",
  "photo",
  "photoShared",
  "localCreatedAt",
  "status",
  "retryCount",
  "retryStartedAt",
  "retryOwnerId",
  "lastError",
])

function invalidDraft(): never {
  throw new Error("invalid_draft")
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function expectedType(value: unknown, expected: "string" | "number" | "boolean" | "string_or_number"): boolean {
  if (expected === "string_or_number") return typeof value === "string" || (typeof value === "number" && Number.isFinite(value))
  return typeof value === expected && (expected !== "number" || Number.isFinite(value))
}

function validateDraft(value: TaskDraft): TaskDraft {
  if (!isRecord(value) || Object.keys(value).some((key) => !draftKeys.has(key))) return invalidDraft()
  if (typeof value.userId !== "string" || !value.userId || typeof value.taskId !== "string" || !value.taskId) return invalidDraft()
  if (!Object.hasOwn(allowedFields, value.evidenceKind) || !idPattern.test(value.idempotencyKey)) return invalidDraft()
  if (value.uploadIntentId !== undefined && (!idPattern.test(value.uploadIntentId) || !value.photo || (value.evidenceKind !== "photo" && value.evidenceKind !== "journal_or_photo"))) return invalidDraft()
  if (!isRecord(value.fields) || value.fields instanceof Blob) return invalidDraft()
  if (Object.entries(value.fields).some(([key, field]) => !Object.hasOwn(allowedFields[value.evidenceKind], key) || !expectedType(field, allowedFields[value.evidenceKind][key]))) {
    return invalidDraft()
  }
  if (value.evidenceKind === "counter_or_confirmation" && "count" in value.fields && "confirmed" in value.fields) return invalidDraft()
  if (typeof value.photoShared !== "boolean" || (value.photoShared && value.evidenceKind !== "photo" && value.evidenceKind !== "journal_or_photo")) return invalidDraft()
  if (typeof value.localCreatedAt !== "number" || !Number.isFinite(value.localCreatedAt)) return invalidDraft()
  if (!validStatuses.includes(value.status) || !Number.isInteger(value.retryCount) || value.retryCount < 0) return invalidDraft()
  if (value.retryStartedAt !== undefined && (typeof value.retryStartedAt !== "number" || !Number.isFinite(value.retryStartedAt))) return invalidDraft()
  if (value.retryOwnerId !== undefined && (typeof value.retryOwnerId !== "string" || !value.retryOwnerId)) return invalidDraft()
  if (value.lastError !== undefined && (typeof value.lastError !== "string" || !safeErrorPattern.test(value.lastError))) return invalidDraft()

  if (value.photo !== undefined) {
    if (!(value.photo instanceof Blob) || value.photo.type !== "image/jpeg" || value.photo.size <= 0 || value.photo.size > maxLocalPhotoBytes) return invalidDraft()
    if (value.evidenceKind !== "photo" && value.evidenceKind !== "journal_or_photo") return invalidDraft()
    if (value.evidenceKind === "journal_or_photo" && "note" in value.fields) return invalidDraft()
  }

  return {
    userId: value.userId,
    taskId: value.taskId,
    evidenceKind: value.evidenceKind,
    idempotencyKey: value.idempotencyKey,
    ...(value.uploadIntentId ? { uploadIntentId: value.uploadIntentId } : {}),
    fields: { ...value.fields } as DraftFields,
    ...(value.photo ? { photo: value.photo } : {}),
    photoShared: value.photoShared,
    localCreatedAt: value.localCreatedAt,
    status: value.status,
    retryCount: value.retryCount,
    ...(value.retryStartedAt !== undefined ? { retryStartedAt: value.retryStartedAt } : {}),
    ...(value.retryOwnerId ? { retryOwnerId: value.retryOwnerId } : {}),
    ...(value.lastError ? { lastError: value.lastError } : {}),
  }
}

export function createTaskDraftStore(databaseName = OFFLINE_DATABASE_NAME): TaskDraftStore & { close: () => void } {
  const db = new OfflineDraftDatabase(databaseName)

  return {
    async get(userId, taskId) {
      return (await db.drafts.get([userId, taskId])) ?? null
    },

    async put(input) {
      const draft = validateDraft(input)
      return db.transaction("rw", db.drafts, async () => {
        const existing = await db.drafts.get([draft.userId, draft.taskId])
        if (existing) {
          if (!allowedTransitions[existing.status].includes(draft.status)) throw new Error("invalid_status_transition")
          if (existing.status === "retrying" && draft.status === "retrying" && existing.retryOwnerId !== draft.retryOwnerId) {
            throw new Error("retry_owned_by_another_session")
          }
          const updated = { ...draft, idempotencyKey: existing.idempotencyKey }
          if (updated.status !== "retrying") {
            delete updated.retryStartedAt
            delete updated.retryOwnerId
          }
          await db.drafts.put(updated)
          return updated
        }
        if (draft.status !== "draft" && draft.status !== "pending") throw new Error("invalid_status_transition")
        await db.drafts.add(draft)
        return draft
      })
    },

    async listForUser(userId) {
      return db.drafts.where("userId").equals(userId).sortBy("localCreatedAt")
    },

    async claimPending(userId, taskId, retryOwnerId) {
      return db.transaction("rw", db.drafts, async () => {
        const current = await db.drafts.get([userId, taskId])
        if (!current) return null
        const now = Date.now()
        const canRecover = current.status === "retrying" && (
          !current.retryOwnerId || !current.retryStartedAt || current.retryOwnerId === retryOwnerId
          || now - current.retryStartedAt >= retryLeaseMs
        )
        if (current.status !== "pending" && !canRecover) return null
        const claimed: TaskDraft = {
          ...current,
          status: "retrying",
          retryCount: current.retryCount + 1,
          retryStartedAt: now,
          retryOwnerId,
        }
        delete claimed.lastError
        await db.drafts.put(claimed)
        return claimed
      })
    },

    async renewRetryLease(userId, taskId, retryOwnerId) {
      return db.transaction("rw", db.drafts, async () => {
        const current = await db.drafts.get([userId, taskId])
        if (!current || current.status !== "retrying" || current.retryOwnerId !== retryOwnerId) return false
        await db.drafts.put({ ...current, retryStartedAt: Date.now() })
        return true
      })
    },

    async remove(userId, taskId) {
      await db.drafts.delete([userId, taskId])
    },

    async clearForUser(userId) {
      await db.drafts.where("userId").equals(userId).delete()
    },

    close() {
      db.close()
    },
  }
}
