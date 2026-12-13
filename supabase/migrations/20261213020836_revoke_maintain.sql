-- Production hardening (2026-12-12): Postgres 17 added the MAINTAIN privilege (VACUUM, ANALYZE, CLUSTER, REINDEX,
-- REFRESH MATERIALIZED VIEW, LOCK TABLE), and Supabase's default privileges grant it on every new public table. RLS does
-- not govern it. The app's API can't use it, but signed-in users must hold no table privilege beyond what the app needs
-- (same rule as final review F1, supabase/README.md). information_schema doesn't list MAINTAIN, so the privilege test
-- now asks has_table_privilege directly.
revoke maintain on all tables in schema public from anon, authenticated;
