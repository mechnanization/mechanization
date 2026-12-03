-- 0124_staff_day3ati_role
--
-- The Day3ati role an administrator chose for a staff account, and what that
-- role allows.
--
-- == What it is for ======================================================
--
--   users.day3atiRole         the key of the one Day3ati role this account
--                             holds in the municipality's village
--                             (`news_editor`, `complaints_officer`, or a role
--                             the village made itself), as Day3ati lists them
--                             in `GET /api/v1/integration/tenants/{tenant}/roles`.
--                             NULL: the account is ours alone, with no Day3ati
--                             account. Chosen in the staff form (decision of
--                             2026-12-02), replacing the two rules that worked
--                             it out before: `news_editor` for SUPER_ADMIN and
--                             ADMINISTRATIVE_OFFICER, `complaints_officer` for
--                             `handlesComplaints` (0123).
--   users.day3atiPermissions  the permissions Day3ati listed for that role
--                             when it was last chosen or synced
--                             (`news.write`, `complaints.manage`, …). Our own
--                             News and Complaints screens follow them (the same
--                             decision); Day3ati checks its own on every call.
--                             Empty while there is no role.
--
-- `handlesComplaints` (0123) stays, unread by the code that uses these. Its
-- drop is a later contract release.
--
-- Two CHECKs: `users_day3ati_role_staff_only` (a citizen row carries neither)
-- and `users_day3ati_permissions_need_role` (no permissions without a role).
-- `users_day3ati_role_key` bounds the key's length; its spelling is Day3ati's.
--
-- 0125 fills both columns for the accounts that hold a role today.
--
-- == Safety ==============================================================
--
-- Additive only: one nullable column, one NOT NULL column with a constant
-- default (a catalogue change on Postgres 11 and later, no row rewritten), and
-- three CHECKs every existing row passes (NULL and the empty array). Adding a
-- CHECK reads `users` once under the lock the ALTER already holds; the table is
-- a few thousand rows per municipality, so that is sub-second. The build
-- serving production when this lands never reads or writes either column, so a
-- rollback is a redeploy. Idempotent: every statement can run twice. Ships
-- alone, before the code that uses it (CLAUDE.md non-negotiable 5).

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "day3atiRole" TEXT;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "day3atiPermissions" TEXT[] NOT NULL DEFAULT '{}'::TEXT[];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
     WHERE c.conname = 'users_day3ati_role_staff_only'
       AND n.nspname = CURRENT_SCHEMA()
  ) THEN
    ALTER TABLE "users"
      ADD CONSTRAINT "users_day3ati_role_staff_only"
      CHECK ("kind" = 'STAFF' OR ("day3atiRole" IS NULL AND cardinality("day3atiPermissions") = 0));
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
     WHERE c.conname = 'users_day3ati_permissions_need_role'
       AND n.nspname = CURRENT_SCHEMA()
  ) THEN
    ALTER TABLE "users"
      ADD CONSTRAINT "users_day3ati_permissions_need_role"
      CHECK ("day3atiRole" IS NOT NULL OR cardinality("day3atiPermissions") = 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
     WHERE c.conname = 'users_day3ati_role_key'
       AND n.nspname = CURRENT_SCHEMA()
  ) THEN
    ALTER TABLE "users"
      ADD CONSTRAINT "users_day3ati_role_key"
      CHECK ("day3atiRole" IS NULL OR char_length("day3atiRole") BETWEEN 1 AND 100);
  END IF;
END
$$;
