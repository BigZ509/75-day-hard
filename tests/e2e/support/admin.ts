import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"

import { createClient } from "@supabase/supabase-js"

import { localDatabaseContainer, localStack } from "../../support/local-stack"

const stack = localStack()

/** Bypasses RLS. Only for setting up states the UI can't reach (e.g. a used-up invite). Never given to the app. */
export const admin = createClient(stack.url, stack.secretKey, { auth: { persistSession: false, autoRefreshToken: false } })

export const sha256 = (token: string) => createHash("sha256").update(token).digest("hex")

/**
 * Runs the closure for the challenge of the squad this person belongs to, as if it were `time` (local) on the day
 * `daysAfterStart` after its start: 1 + "00:00:01" closes day 1 just after midnight. Runs as the database owner (the
 * closure has no client entry point, D-027); only that one challenge is touched. Returns the number of days closed.
 */
export function closeDaysFor(email: string, daysAfterStart = 1, time = "00:00:01"): number {
  const sql = `select private.close_due_days(
      (c.start_date + ${Number(daysAfterStart)} + time '${time.replace(/[^0-9:]/g, "")}') at time zone c.timezone, c.id)
    from public.challenges c
    join public.group_members m on m.group_id = c.group_id
    join auth.users u on u.id = m.user_id
    where u.email = '${email.replace(/'/g, "''")}'`
  const out = execFileSync("docker", ["exec", localDatabaseContainer(), "psql", "-U", "postgres", "-d", "postgres", "-Atc", sql], { encoding: "utf8" })
  return Number(out.trim())
}

/**
 * Makes this person's challenge finished and final: its start (and their goals' approval) move 80 days back, then the
 * closure runs for days 1-75 and, a day later, finalizes them. One psql call is one transaction, so the real 5-minute
 * closure job can't interleave.
 */
export function finishChallengeFor(email: string): void {
  const challenge = `(select c.id from public.challenges c join public.group_members m on m.group_id = c.group_id
    join auth.users u on u.id = m.user_id where u.email = '${email.replace(/'/g, "''")}')`
  const at = (days: number, time: string) => `((select start_date from public.challenges where id = ${challenge}) + ${days} + time '${time}')
    at time zone (select timezone from public.challenges where id = ${challenge})`
  const sql = `update public.challenges set start_date = start_date - 80 where id = ${challenge};
    update public.commitments set approved_at = approved_at - interval '80 days' where challenge_id = ${challenge};
    select private.close_due_days(${at(77, "01:00:00")}, ${challenge});
    select private.close_due_days(${at(78, "02:00:00")}, ${challenge});`
  execFileSync("docker", ["exec", localDatabaseContainer(), "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-Atc", sql], { encoding: "utf8" })
}

/**
 * Gives this person a past: the challenge moves back so that `done.length` days are over, with that many of their eight
 * tasks done on each day, and the closure runs for those days. Today is then the next day. One transaction, like
 * finishChallengeFor. Seeds results only: no XP, evidence or photos.
 */
export function closePastDaysFor(email: string, done: number[]): void {
  const days = done.length
  const user = `(select id from auth.users where email = '${email.replace(/'/g, "''")}')`
  const challenge = `(select c.id from public.challenges c join public.group_members m on m.group_id = c.group_id where m.user_id = ${user})`
  const sql = `update public.commitments set approved_at = approved_at - interval '${days} days' where challenge_id = ${challenge};
    update public.challenges set start_date = start_date - ${days} where id = ${challenge};
    ${done
      .map(
        (count, i) => `select private.ensure_day_tasks(${challenge}, ${user}, ${i + 1});
    update public.daily_tasks set status = 'completed', completed_at = now() where id in (
      select id from public.daily_tasks where challenge_id = ${challenge} and user_id = ${user} and day_index = ${i + 1} order by slot_id limit ${Number(count)});`
      )
      .join("\n")}
    select private.close_due_days(now(), ${challenge});`
  execFileSync("docker", ["exec", localDatabaseContainer(), "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-Atc", sql], { encoding: "utf8" })
}
