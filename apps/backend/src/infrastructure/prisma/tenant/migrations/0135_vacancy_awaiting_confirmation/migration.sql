-- 0135_vacancy_awaiting_confirmation
--
-- «تأكيد الشغور» becomes two acts: an inspector's report, and the office's
-- confirmation of it (D-5, decided 2026-12-10; docs/open-decisions.md §32 D8c).
--
-- == What it is for ======================================================
--
-- A standing row in `unit_vacancy_confirmations` is relief: `vacancyProvenFor`
-- (shared-schemas `unit-status-rule.ts`) lets it exempt the flat from the
-- occupancy fee for its calendar year. Until now any role that writes the
-- register could write that row, so a field inspector's visit was relief on
-- the spot. The product owner decided:
--
--   * a field inspector reports a vacancy. The flat reads «شاغرة» at once, but
--     its relief waits for the office («بانتظار تأكيد البلدية»), in any year.
--   * SUPER_ADMIN, ADMINISTRATIVE_OFFICER and COLLECTOR confirm it
--     (`VACANCY_CONFIRM_ROLES`). Their own finding is a confirmation at once,
--     as every row is today.
--
--   "awaitingConfirmation"  true while the row is a report nobody confirmed.
--   "approvedById"          who confirmed a report, and when. Null on a row
--   "approvedAt"            that was a confirmation from the start.
--
-- `confirmedById` keeps its meaning: who wrote the row. On a report, that is
-- the reporter.
--
-- == The rules, in the database ==========================================
--
--   *_approver_has_date        an approver is never recorded without the
--                              moment of approval.
--   *_awaiting_unapproved      a row still awaiting confirmation carries no
--                              approval.
--
-- The first is one-way on purpose. `approvedById` is `ON DELETE SET NULL`, as
-- `confirmedById` and `endedById` are: the finding outlives the officer. A
-- two-way pair would refuse that SET NULL and so refuse to delete any user who
-- ever approved a vacancy. One-way, the row keeps `approvedAt` and still reads
-- as approved after the account is gone — exactly as `_ended_pair` (0043)
-- ties `endedAt` to `endReason` and leaves `endedById` free.
--
-- == Additive ============================================================
--
-- Three new columns, no backfill. `awaitingConfirmation` is NOT NULL with a
-- constant default, which Postgres stores in the catalog without rewriting the
-- table, so every existing row reads false: every confirmation written before
-- this migration stays relief, and the previous release, which never names
-- the columns, keeps working against this schema.
--
-- Adding the foreign key and the two CHECKs scans the table once under its
-- lock. It holds one row per vacancy ever recorded in the town, a few thousand
-- at most, so the scan is short. No index is added for `approvedById`: none
-- exists for `confirmedById` or `endedById` either, and nothing filters on it.
--
-- Written unqualified: the migrator sets `search_path` to the target tenant
-- schema before running this.

ALTER TABLE "unit_vacancy_confirmations"
  ADD COLUMN IF NOT EXISTS "awaitingConfirmation" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "unit_vacancy_confirmations"
  ADD COLUMN IF NOT EXISTS "approvedById" UUID;
ALTER TABLE "unit_vacancy_confirmations"
  ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3);

DO $$
DECLARE
  c RECORD;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint k JOIN pg_namespace n ON n.oid = k.connamespace
    WHERE k.conname = 'unit_vacancy_confirmations_approvedById_fkey' AND n.nspname = CURRENT_SCHEMA()
  ) THEN
    ALTER TABLE "unit_vacancy_confirmations"
      ADD CONSTRAINT "unit_vacancy_confirmations_approvedById_fkey"
      FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  FOR c IN
    SELECT * FROM (VALUES
      ('unit_vacancy_confirmations_approver_has_date',
         'CHECK ("approvedById" IS NULL OR "approvedAt" IS NOT NULL)'),
      ('unit_vacancy_confirmations_awaiting_unapproved',
         'CHECK (NOT "awaitingConfirmation" OR ("approvedById" IS NULL AND "approvedAt" IS NULL))')
    ) AS t(name, definition)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint k JOIN pg_namespace n ON n.oid = k.connamespace
      WHERE k.conname = c.name AND n.nspname = CURRENT_SCHEMA()
    ) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s', 'unit_vacancy_confirmations', c.name, c.definition);
    END IF;
  END LOOP;
END
$$;
