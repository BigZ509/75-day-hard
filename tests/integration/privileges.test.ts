import { describe, expect, it } from "vitest"

import { psql } from "./supabase"

/**
 * Every table in `public`, present and future (supabase/README.md rule 5): RLS on, signed-out visitors get nothing,
 * signed-in users may only read (where allowed), and the only client-writable column is profiles.handle. A table added
 * without the README's revokes fails here, because Supabase grants ALL on new tables by default.
 *
 * One named exception (D-040): the personal roadmap tables are private, non-scoring data their owner writes directly
 * under owner RLS policies. They are excluded from the generic checks BY NAME and have their exact grants asserted below.
 */
const OWNER_WRITABLE = ["roadmap_milestones", "roadmap_tasks", "roadmaps"]
const OWNER_WRITABLE_SQL = OWNER_WRITABLE.map((t) => `'${t}'`).join(", ")
const NOT_OWNER_WRITABLE = `table_name not in (${OWNER_WRITABLE_SQL})`
const READABLE = [
  "activity_events", "avatar_notices", "challenge_rules", "challenges", "commitments", "daily_results", "daily_tasks", "group_members", "groups", "milestone_checkins", "notifications",
  "point_ledger", "profiles", "proof_photos", "rule_acceptances", "submissions",
]

describe("privileges on every public table", () => {
  it("has row-level security switched on everywhere", () => {
    expect(psql("select tablename from pg_tables where schemaname = 'public' and not rowsecurity order by 1")).toEqual([])
  })

  it("gives signed-in users table-level SELECT only on the readable tables, and signed-out visitors nothing", () => {
    const grants = psql(
      `select grantee || ' ' || table_name || ' ' || privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and grantee in ('anon', 'authenticated') and ${NOT_OWNER_WRITABLE} order by 1`
    )
    expect(grants).toEqual(READABLE.map((table) => `authenticated ${table} SELECT`))
  })

  it("allows exactly one column write: a user's own profile handle", () => {
    const writes = psql(
      `select grantee || ' ' || table_name || '.' || column_name || ' ' || privilege_type from information_schema.column_privileges
       where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT' and ${NOT_OWNER_WRITABLE} order by 1`
    )
    expect(writes).toEqual(["authenticated profiles.handle UPDATE"])
  })

  it("leaves no other table privilege to client roles, including ones information_schema doesn't list (MAINTAIN)", () => {
    // has_table_privilege asks Postgres itself, so privileges added in newer versions (Postgres 17's MAINTAIN) are seen too.
    const extra = psql(
      `select r.rolname || ' ' || c.relname || ' ' || p.priv
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       cross join (values ('anon'), ('authenticated')) as r(rolname)
       cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) as p(priv)
       where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f') -- tables, partitions, views, mat. views, foreign (hotfix review R1)
         and has_table_privilege(r.rolname, c.oid, p.priv)
         and c.relname not in (${OWNER_WRITABLE_SQL})
       order by 1`
    )
    expect(extra).toEqual([])
  })

  it("keeps push subscription material and delivery tables unreadable to clients", () => {
    expect(
      psql(
        `select tablename || ' ' || rowsecurity::text from pg_tables
         where schemaname = 'public' and tablename in ('push_subscriptions', 'notification_preferences') order by 1`
      ),
    ).toEqual(["notification_preferences true", "push_subscriptions true"])
    expect(
      psql(
        `select has_table_privilege('anon', 'public.push_subscriptions', 'SELECT')::text,
                has_table_privilege('authenticated', 'public.push_subscriptions', 'SELECT')::text,
                has_table_privilege('authenticated', 'public.notification_preferences', 'SELECT')::text,
                has_table_privilege('authenticated', 'private.push_delivery_outbox', 'SELECT')::text,
                has_table_privilege('authenticated', 'vault.decrypted_secrets', 'SELECT')::text`
      ),
    ).toEqual(["false|false|false|false|false"])
  })

  it.each([
    "public.claim_push_deliveries(integer,integer)",
    "public.prepare_push_delivery(uuid,uuid)",
    "public.complete_push_delivery(uuid,uuid)",
    "public.fail_push_delivery(uuid,uuid,text,integer)",
  ])("exposes worker RPC %s only to service_role", (fn) => {
    expect(
      psql(
        `select has_function_privilege('anon', '${fn}', 'EXECUTE')::text,
                has_function_privilege('authenticated', '${fn}', 'EXECUTE')::text,
                has_function_privilege('service_role', '${fn}', 'EXECUTE')::text`
      ),
    ).toEqual(["false|false|true"])
  })

  it("opens the squad's read functions to signed-in users only, and their helper to no client (T-107, T-109)", () => {
    const roles = (fn: string) => psql(`select has_function_privilege('anon', '${fn}', 'EXECUTE')::text, has_function_privilege('authenticated', '${fn}', 'EXECUTE')::text`)
    expect(roles("public.get_weekly_recap(uuid,integer)")).toEqual(["false|true"])
    expect(roles("public.get_feed_interaction_summaries(uuid[])")).toEqual(["false|true"])
    expect(roles("private.feed_interaction_event_group(uuid)")).toEqual(["false|false"])
  })

  it("lets signed-in users, and nobody else, mark notifications read, for every squad or for one (T-113)", () => {
    for (const fn of ["public.mark_notifications_read(uuid[])", "public.mark_squad_notifications_read(uuid)"]) {
      expect(psql(`select has_function_privilege('anon', '${fn}', 'EXECUTE')::text, has_function_privilege('authenticated', '${fn}', 'EXECUTE')::text`), fn).toEqual(["false|true"])
      expect(psql(`select prosecdef::text || ' ' || array_to_string(proconfig, ',') from pg_proc where oid = '${fn}'::regprocedure`), fn).toEqual(['true search_path=""'])
    }
  })

  it("lets signed-in users, and nobody else, ask to change who sees a photo (T-110)", () => {
    const fn = "public.set_photo_sharing(uuid,boolean)"
    expect(psql(`select has_function_privilege('anon', '${fn}', 'EXECUTE')::text, has_function_privilege('authenticated', '${fn}', 'EXECUTE')::text`)).toEqual(["false|true"])
  })

  it("keeps avatars behind their commands: members can't write them, and only the server route finishes an upload (T-111)", () => {
    const roles = (fn: string) => psql(`select ${["anon", "authenticated", "service_role"].map((role) => `has_function_privilege('${role}', '${fn}', 'EXECUTE')::text`).join(", ")}`)[0]
    for (const fn of ["set_avatar(text)", "create_avatar_upload(uuid,text)", "rename_squad_avatar(uuid,text)", "remove_avatar_picture(uuid)", "dismiss_avatar_notice()"]) expect(roles(`public.${fn}`), fn).toMatch(/^false\|true/)
    for (const fn of ["finish_avatar_upload(uuid,text)", "list_avatar_files_to_delete()", "forget_deleted_avatar_files(text[])"]) expect(roles(`public.${fn}`), fn).toBe("false|false|true")
    for (const fn of ["visible_avatar(uuid)", "queue_avatar_file()", "leave_squad_avatar()"]) expect(roles(`private.${fn}`), fn).toMatch(/^false\|false/)
    // Readable columns only: never the storage path or who added a picture.
    expect(psql("select column_name from information_schema.column_privileges where table_name = 'avatar_pictures' and grantee = 'authenticated' order by 1")).toEqual(["created_at", "group_id", "id", "name", "owner_id"])
    expect(psql("select grantee from information_schema.column_privileges where table_name = 'avatar_pictures' and grantee = 'anon'")).toEqual([])
    expect(psql("select has_table_privilege(r, t, 'SELECT')::text from unnest(array['anon','authenticated']) r, unnest(array['private.avatar_files_to_delete','private.avatar_upload_attempts']) t")).toEqual(["false", "false", "false", "false"])
    expect(psql("select public::text from storage.buckets where id = 'avatars'")).toEqual(["false"])
    expect(psql("select count(*) from pg_policies where schemaname = 'storage'")).toEqual(["0"])
  })

  it("keeps the push dispatch scheduler out of client roles' reach", () => {
    expect(
      psql(
        `select has_function_privilege('anon', 'private.trigger_push_dispatch()', 'EXECUTE')::text,
                has_function_privilege('authenticated', 'private.trigger_push_dispatch()', 'EXECUTE')::text,
                has_function_privilege('public', 'private.trigger_push_dispatch()', 'EXECUTE')::text`
      ),
    ).toEqual(["false|false|false"])
  })
})

describe("privileges on the owner-writable roadmap tables (D-040 exception)", () => {
  it("lets signed-in users select, insert and delete (RLS limits them to their own rows), and signed-out visitors nothing", () => {
    const grants = psql(
      `select grantee || ' ' || table_name || ' ' || privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and grantee in ('anon', 'authenticated') and table_name in (${OWNER_WRITABLE_SQL}) order by 1`
    )
    expect(grants).toEqual(OWNER_WRITABLE.flatMap((table) => ["DELETE", "INSERT", "SELECT"].map((p) => `authenticated ${table} ${p}`)))
  })

  it("allows updates only on the content columns, never on ids or owners", () => {
    const updates = psql(
      `select grantee || ' ' || table_name || '.' || column_name from information_schema.column_privileges
       where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type = 'UPDATE'
         and table_name in (${OWNER_WRITABLE_SQL}) order by 1`
    )
    const columns = {
      roadmap_milestones: ["notes", "position", "title", "week"],
      roadmap_tasks: ["criteria", "done", "due_date", "estimated_minutes", "links", "notes", "optional", "position", "title"],
      roadmaps: ["archived", "description", "end_date", "name", "show_on_today", "start_date", "time_zone"],
    }
    expect(updates).toEqual(Object.entries(columns).flatMap(([table, cols]) => cols.map((c) => `authenticated ${table}.${c}`)))
  })

  it("leaves no other privilege: no table-wide UPDATE, TRUNCATE, REFERENCES, TRIGGER or MAINTAIN, and nothing for anon", () => {
    const extra = psql(
      `select r.rolname || ' ' || c.relname || ' ' || p.priv
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       cross join (values ('anon'), ('authenticated')) as r(rolname)
       cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) as p(priv)
       where n.nspname = 'public' and c.relname in (${OWNER_WRITABLE_SQL})
         and has_table_privilege(r.rolname, c.oid, p.priv)
         and not (r.rolname = 'authenticated' and p.priv in ('SELECT', 'INSERT', 'DELETE'))
       order by 1`
    )
    expect(extra).toEqual([])
    expect(psql(`select count(*) from pg_class where relnamespace = 'public'::regnamespace and relname in (${OWNER_WRITABLE_SQL})`)).toEqual(["3"])
  })
})
