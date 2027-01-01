# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## Rules for every new table migration (LOCKED75)
Supabase's default privileges give `anon` and `authenticated` **all** privileges on every new table in `public`
(this project does not change those defaults). Row-level security (RLS) only filters `SELECT`, `INSERT`, `UPDATE`
and `DELETE`; `TRUNCATE`, `TRIGGER` and `REFERENCES` bypass it. So in the same migration that creates a table:

1. `alter table ... enable row level security;` and add a policy for each operation clients may use.
2. `revoke all on <table> from anon;` unless signed-out visitors truly need it.
3. Revoke from `authenticated` everything it must not do directly, always including
   `truncate, references, trigger, maintain` (`maintain` is Postgres 17's VACUUM/ANALYZE/LOCK privilege). Keep `select` (RLS filters rows) and grant writes per column if needed,
   e.g. `grant update (handle) on public.profiles to authenticated;`.
4. Change protected data (roles, scores, results) only through security-definer functions with
   `set search_path = ''` that check `auth.uid()` themselves; revoke their `execute` from `public, anon`.
5. Extend the privilege test in `tests/integration/groups-rls.test.ts` (the "final review F1" case) or add one like
   it, so `npm run test:db` fails if a client role keeps a privilege it shouldn't.

**Exception: private, non-scoring data (D-040).** Personal roadmaps (`roadmaps`, `roadmap_milestones`, `roadmap_tasks`)
are written by their owner directly: owner RLS policies on every operation (`user_id = auth.uid()`), `update` granted
only on content columns, and composite `(parent_id, user_id)` foreign keys so a child can only sit under its owner's
parent. Use this only for data that is private and never affects XP, results, the feed or notifications. See
`migrations/20261221000000_roadmaps.sql` and the named exception in `tests/integration/privileges.test.ts`.

## Photos in the `proof` bucket (LOCKED75)
The bucket is private and has no client policies: only the two photo routes read or write it, with the secret key.
- `<photo id>.jpg` is the original (at most 2048 px, no metadata). `proof_photos` has a row for it.
- `<photo id>.small-v1.jpg` and `<photo id>.medium-v1.jpg` are smaller copies of a **task** photo (`lib/proof/copies.ts`).
  They have no row, can't be requested by name, and are made again on the next view if they are missing. Check-in photos
  have none.
- **Whoever adds photo deletion (D-033) must delete the copies too**, of every version, or a deleted photo survives as a copy.
