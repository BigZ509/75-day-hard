import Dexie, { type Table } from "dexie"

import type { TaskDraft } from "./drafts"

export const OFFLINE_DATABASE_NAME = "locked75-offline"

export class OfflineDraftDatabase extends Dexie {
  drafts!: Table<TaskDraft, [string, string]>

  constructor(name = OFFLINE_DATABASE_NAME) {
    super(name)
    this.version(1).stores({
      drafts: "[userId+taskId], userId, status, localCreatedAt",
    })
  }
}
