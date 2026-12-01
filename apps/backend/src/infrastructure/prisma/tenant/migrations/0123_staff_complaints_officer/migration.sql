-- 0123_staff_complaints_officer
--
-- Numbering: written as 0119 on 2026-11-30 and renumbered on 2026-12-01, when
-- 0120-0122 reached develop first; under 0119 it would have sorted before them.
-- Nothing else changed, and every statement is idempotent, so a database that
-- applied it as 0119 replays it here as a no-op.
--
-- Which staff accounts handle residents' complaints, and who they are on Day3ati.
--
-- == What it is for ======================================================
--
--   users.handlesComplaints  an administrator's switch: this account handles
--                            the municipality's complaints on Day3ati. Day3ati
--                            gives one user one role, so such an account is
--                            provisioned there as `complaints_officer` instead
--                            of `news_editor`, and stops managing News
--                            (decision of 2026-11-30, D3-410).
--   users.day3atiUserId      the id Day3ati returned when it provisioned the
--                            account (D3-411). Teams and assignments on
--                            Day3ati name people by it. NULL until a
--                            provisioning succeeds, and again once the account
--                            is removed there.
--
-- Staff accounts only, held by `users_complaints_staff_only`: a citizen row
-- carries neither the switch nor a Day3ati id.
--
-- == Safety ==============================================================
--
-- Additive only: one column NOT NULL with a constant default (a catalogue
-- change on Postgres 11 and later, no row rewritten), one nullable column, and
-- a CHECK that every existing row passes (false and NULL). Adding the CHECK
-- reads `users` once under the lock the ALTER already holds; the table is a few
-- thousand rows per municipality, so that is sub-second. The build serving
-- production when this lands never reads or writes either column, so a rollback
-- is a redeploy. Idempotent: every statement can run twice. Ships alone, before
-- the code that uses it (CLAUDE.md non-negotiable 5).

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "handlesComplaints" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "day3atiUserId" UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
     WHERE c.conname = 'users_complaints_staff_only'
       AND n.nspname = CURRENT_SCHEMA()
  ) THEN
    ALTER TABLE "users"
      ADD CONSTRAINT "users_complaints_staff_only"
      CHECK ("kind" = 'STAFF' OR (NOT "handlesComplaints" AND "day3atiUserId" IS NULL));
  END IF;
END
$$;
