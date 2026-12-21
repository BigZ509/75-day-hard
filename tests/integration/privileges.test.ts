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
