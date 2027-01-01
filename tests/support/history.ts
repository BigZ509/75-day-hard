import { execFileSync } from "node:child_process"

import { localDatabaseContainer } from "./local-stack"

/** Photo slots first, so a day with a few finished tasks still has photos. */
const SLOTS = ["workout", "movement", "nutrition", "reading", "hydration", "reflection", "career", "personal_growth"]

export interface HistoryPerson {
  id: string
  /** Finished tasks (0-8) for each day from their first one on; the last number is today, still open */
  done: number[]
  /** Photos shared with the squad? Default yes */
  shares?: boolean
}

interface History {
  challengeId: string
  adminId: string
  people: HistoryPerson[]
  /** ISO time to use as the clock, for tests about midnight and clock changes. Default: the real one */
  now?: string
  /** Leaves yesterday unclosed, as in the minutes between midnight and the closing job. See awayFromClosingJob */
  yesterdayOpen?: boolean
}

/**
 * Gives a test's own challenge a past, for the browser and database tests: tasks, XP, feed events at believable times,
 * photo records, and every past day closed by the real closure with its own midnight as the clock. The challenge must
 * have an admin with approved goals; its day today becomes the last number of `done`. A person with a shorter `done`
 * joined later. Every time is worked out on the squad's own calendar, so nothing lands on the wrong day just after
 * midnight or across a clock change (T-113). One transaction.
 */
export function seedHistory({ challengeId, adminId, people, now, yesterdayOpen = false }: History): void {
  const days = Math.max(...people.map((p) => p.done.length)) - 1 // past days; today is the one after
  const rows = JSON.stringify(people.map((p, at) => ({ id: p.id, at, first: days + 2 - p.done.length, done: p.done, shares: p.shares ?? true })))
  const sql = `
do $$
declare
  c public.challenges%rowtype; person jsonb; member uuid; d integer; i integer; v_first integer; slot text; t public.daily_tasks%rowtype;
  s uuid; at_time timestamptz; photo boolean; step interval;
  v_now timestamptz := ${now ? `'${new Date(now).toISOString()}'` : "now()"};
begin
  update public.challenges set start_date = (v_now at time zone timezone)::date - ${days} where id = '${challengeId}' returning * into c;
  -- Today's tasks are 20 seconds apart up to now, or closer together when the day is younger than that.
  step := least(interval '20 seconds', (v_now - (c.start_date + ${days})::timestamp at time zone c.timezone) / 10);
  update public.commitments set approved_at = c.start_date::timestamp at time zone c.timezone where challenge_id = c.id;
  update public.activity_events set created_at = (c.start_date - 1 + (created_at at time zone c.timezone)::time) at time zone c.timezone where group_id = c.group_id;
  for person in select * from jsonb_array_elements('${rows}'::jsonb) loop
    member := (person->>'id')::uuid;
    v_first := (person->>'first')::integer;
    if member <> '${adminId}' then
      insert into public.group_members (group_id, user_id) values (c.group_id, member);
      insert into public.commitments (challenge_id, user_id, version, preset, targets, status, effective_week, approved_by, approved_at)
      select challenge_id, member, 1, preset, targets, 'approved', private.week_of_day(v_first), '${adminId}', (c.start_date + v_first - 1)::timestamp at time zone c.timezone
      from public.commitments where challenge_id = c.id and user_id = '${adminId}';
    end if;
    for d in v_first..least(${days + 1}, 75) loop
      perform private.ensure_day_tasks(c.id, member, d);
      for i in 1..(person->'done'->>(d - v_first))::integer loop
        slot := (array['${SLOTS.join("','")}'])[i];
        select * into t from public.daily_tasks where challenge_id = c.id and user_id = member and day_index = d and slot_id = slot;
        photo := slot in ('workout', 'movement');
        at_time := case when d > ${days} then v_now - step * (9 - i + (person->>'at')::integer / 20.0)
          else (t.day_date + time '07:10' + make_interval(mins => 95 * i + 13 * (person->>'at')::integer)) at time zone c.timezone end;
        update public.daily_tasks set status = 'completed', completed_at = at_time where id = t.id;
        insert into public.submissions (daily_task_id, user_id, idempotency_key, fields) values (t.id, member, gen_random_uuid(), '{}') returning id into s;
        insert into public.point_ledger (challenge_id, user_id, daily_task_id, submission_id, effect_id, day_index, amount, reason)
        values (c.id, member, t.id, s, 'history:' || t.id, d, t.xp, 'history');
        insert into public.activity_events (group_id, challenge_id, actor_id, type, payload, event_key, created_at)
        values (c.group_id, c.id, member, 'task_completed', jsonb_build_object('slot_id', slot, 'xp', t.xp, 'day', d)
          || case when photo then jsonb_build_object('photo', true, 'shared', person->'shares') else '{}'::jsonb end, 'task_completed:' || t.id, at_time);
        if photo then
          insert into public.proof_photos (object_path, kind, challenge_id, user_id, daily_task_id, shared, created_at)
          values ('challenge/' || c.id || '/user/' || member || '/' || t.id || '.jpg', 'task', c.id, member, t.id, (person->>'shares')::boolean, at_time);
        end if;
      end loop;
    end loop;
  end loop;
  for d in 1..${yesterdayOpen ? days - 1 : days} loop
    at_time := (c.start_date + d + time '00:00:30') at time zone c.timezone;
    perform private.close_due_days(at_time, c.id);
    update public.activity_events set created_at = at_time where challenge_id = c.id and type in ('perfect_day', 'day_missed') and (payload->>'day')::integer = d;
  end loop;
  ${yesterdayOpen ? "" : "perform private.close_due_days(v_now, c.id);"}
end $$;`
  execFileSync("docker", ["exec", "-i", localDatabaseContainer(), "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q"], { encoding: "utf8", input: sql })
}

/**
 * Waits past the real closing job when it is about to run. It closes every challenge's ended days at each fifth minute, so
 * a test that looks at a day that isn't closed yet starts right after it.
 */
export async function awayFromClosingJob(needMs = 20_000): Promise<void> {
  const every = 5 * 60_000
  const left = every - (Date.now() % every)
  if (left < needMs) await new Promise((resolve) => setTimeout(resolve, left + 5_000))
}
