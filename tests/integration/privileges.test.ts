import { describe, expect, it } from "vitest"

import { psql } from "./supabase"

/**
 * Every table in `public`, present and future (supabase/README.md rule 5): RLS on, signed-out visitors get nothing,
 * signed-in users may only read (where allowed), and the only client-writable column is profiles.handle. A table added
 * without the README's revokes fails here, because Supabase grants ALL on new tables by default.
 */
const READABLE = [
  "activity_events", "challenge_rules", "challenges", "commitments", "daily_results", "daily_tasks", "group_members", "groups", "milestone_checkins", "notifications",
  "point_ledger", "profiles", "proof_photos", "rule_acceptances", "submissions",
]

describe("privileges on every public table", () => {
  it("has row-level security switched on everywhere", () => {
    expect(psql("select tablename from pg_tables where schemaname = 'public' and not rowsecurity order by 1")).toEqual([])
  })

  it("gives signed-in users table-level SELECT only on the readable tables, and signed-out visitors nothing", () => {
    const grants = psql(
      `select grantee || ' ' || table_name || ' ' || privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and grantee in ('anon', 'authenticated') order by 1`
    )
    expect(grants).toEqual(READABLE.map((table) => `authenticated ${table} SELECT`))
  })

  it("allows exactly one column write: a user's own profile handle", () => {
    const writes = psql(
      `select grantee || ' ' || table_name || '.' || column_name || ' ' || privilege_type from information_schema.column_privileges
       where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT' order by 1`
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
