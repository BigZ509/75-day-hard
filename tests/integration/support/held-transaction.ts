import { spawn } from "node:child_process"

import { localDatabaseContainer, psql } from "../supabase"

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export const sqlText = (value: string) => `'${value.replace(/'/g, "''")}'`

/**
 * Counts granted and waiting holds on the transaction-level advisory lock that `register_push_subscription` takes for
 * an endpoint. pg_locks splits the bigint key into classid (high 32 bits) and objid (low 32 bits); objsubid=1 marks a
 * single-bigint key.
 */
export function endpointLockHolds(endpoint: string): { granted: number; waiting: number } {
  const [granted, waiting] = psql(
    `with k as (select hashtextextended(${sqlText(endpoint)}, 0) as k)
     select count(*) filter (where l.granted) || '|' || count(*) filter (where not l.granted)
     from pg_locks l, k
     where l.locktype = 'advisory' and l.objsubid = 1
       and l.database = (select oid from pg_database where datname = current_database())
       and l.classid::bigint = ((k.k >> 32) & 4294967295) and l.objid::bigint = (k.k & 4294967295)`,
  )[0].split("|").map(Number)
  return { granted, waiting }
}

/** Number of backends currently blocked on a heavyweight lock while running a statement that mentions `text`. */
export function sessionsWaitingOn(text: string): number {
  return Number(
    psql(`select count(*) from pg_stat_activity where wait_event_type = 'Lock' and query ilike ${sqlText(`%${text}%`)}`)[0],
  )
}

/**
 * Opens a separate psql session as the database owner and runs `statements` inside an open transaction, keeping stdin
 * open so the transaction (and its locks or uncommitted rows) stays held until `commit()`. Used to make lock-ordering
 * tests deterministic instead of relying on request timing.
 */
export async function openHeldTransaction(statements: string, ready: () => boolean, readyMs = 2000) {
  const child = spawn(
    "docker",
    ["exec", "-i", localDatabaseContainer(), "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"],
    { stdio: ["pipe", "ignore", "pipe"] },
  )
  let exited = false
  let stderr = ""
  const exit = new Promise<void>((resolve) => child.once("exit", () => ((exited = true), resolve())))
  child.stderr.on("data", (chunk) => (stderr += String(chunk)))
  child.stdin.write(`begin;\n${statements}\n`)

  // Polls with a real await between checks so Node can send and receive the RPC requests under test meanwhile.
  async function waitUntil(condition: () => boolean, label: string, ms: number) {
    const deadline = Date.now() + ms
    while (Date.now() < deadline) {
      if (exited) throw new Error(`held transaction exited before ${label}: ${stderr.trim()}`)
      if (condition()) return
      await sleep(30)
    }
    throw new Error(`timed out after ${ms}ms waiting for ${label}`)
  }

  await waitUntil(ready, "the held transaction to be ready", readyMs)
  return {
    waitUntil,
    async commit() {
      if (!exited) {
        child.stdin.write("commit;\n")
        child.stdin.end()
      }
      await Promise.race([exit, sleep(3000)])
      if (!exited) child.kill("SIGKILL")
    },
    kill() {
      if (!exited) child.kill("SIGKILL")
    },
  }
}

/** Turns a promise into a settled result right away, so a rejection is never unhandled while the test polls. */
export function settle<T>(promise: Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  return promise.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  )
}

export async function withDeadline<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`${label} did not settle in ${ms}ms`)), ms)))
  try {
    return await Promise.race([promise, timeout])
  } finally {
    clearTimeout(timer)
  }
}
