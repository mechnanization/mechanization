-- 0134_late_penalty_per_billing
--
-- Art. 109's late penalty chosen per billing, at a rate the municipality sets
-- (BF-88, decided 2026-12-09; docs/billing-charges-plan.md §8).
--
-- == What it is for ======================================================
--
-- Until now every penalisable bill drew 2% a month (the code's constant
-- `ART_109_PERCENT_PER_MONTH`), and only a fee type's switch
-- (`fee_types."lateFeeApplies"`, 0127) could turn it off, for every notice of
-- the type at once. The product owner decided:
--
--   * a billing (a fee notice, or «تكليف مباشر») says whether it carries the
--     penalty. The box starts as the fee type says; a type that is off keeps
--     it off. It is fixed when the billing is issued.
--   * the rate is the municipality's setting, 2% to start, and a clerk may
--     type another for one billing.
--   * a bill keeps the rate it was issued with: moving the setting later
--     never rewrites a penalty already running.
--
--   system_settings."latePenaltyPercent"   the municipality's rate, % a month.
--   fee_notices."lateFeeApplies"           the notice's choice, which the
--   fee_notices."latePenaltyPercent"       recurring run copies onto each new
--                                          bill it raises.
--   citizen_payments."lateFeeApplies"      what the nightly job and the bill's
--   citizen_payments."latePenaltyPercent"  screen read: the bill's own.
--
-- == The rules, in the database ==========================================
--
--   *_late_penalty_percent_range   a rate above 0 and at most 100.
--
-- == Safety ==============================================================
--
-- Additive: five columns, each with a constant default, so ADD COLUMN writes
-- no row (Postgres 11+ keeps the default in the catalogue). Every notice and
-- bill already issued reads true and 2%, which is what the build serving
-- production does today, and that build never reads the columns. The CHECKs
-- hold on every existing row by their defaults. No citizen row is read.

ALTER TABLE "system_settings"  ADD COLUMN IF NOT EXISTS "latePenaltyPercent" DECIMAL(5,2) NOT NULL DEFAULT 2;
ALTER TABLE "fee_notices"      ADD COLUMN IF NOT EXISTS "lateFeeApplies"     BOOLEAN      NOT NULL DEFAULT true;
ALTER TABLE "fee_notices"      ADD COLUMN IF NOT EXISTS "latePenaltyPercent" DECIMAL(5,2) NOT NULL DEFAULT 2;
ALTER TABLE "citizen_payments" ADD COLUMN IF NOT EXISTS "lateFeeApplies"     BOOLEAN      NOT NULL DEFAULT true;
ALTER TABLE "citizen_payments" ADD COLUMN IF NOT EXISTS "latePenaltyPercent" DECIMAL(5,2) NOT NULL DEFAULT 2;

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT * FROM (VALUES
      ('system_settings',  'system_settings_late_penalty_percent_range',
         'CHECK ("latePenaltyPercent" > 0 AND "latePenaltyPercent" <= 100)'),
      ('fee_notices',      'fee_notices_late_penalty_percent_range',
         'CHECK ("latePenaltyPercent" > 0 AND "latePenaltyPercent" <= 100)'),
      ('citizen_payments', 'citizen_payments_late_penalty_percent_range',
         'CHECK ("latePenaltyPercent" > 0 AND "latePenaltyPercent" <= 100)')
    ) AS t(tbl, name, definition)
  LOOP
    -- Scoped to this schema: a constraint name is per table, and pg_constraint is database-wide.
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint k JOIN pg_namespace n ON n.oid = k.connamespace
      WHERE k.conname = c.name AND n.nspname = CURRENT_SCHEMA()
    ) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s', c.tbl, c.name, c.definition);
    END IF;
  END LOOP;
END
$$;
