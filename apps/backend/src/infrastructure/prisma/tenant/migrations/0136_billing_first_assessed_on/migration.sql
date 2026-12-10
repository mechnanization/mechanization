-- 0136_billing_first_assessed_on
--
-- == What it is for =====================================================
-- The recurring biller records the first municipal day it finished assessing
-- a notice's period, even if it billed nobody. The latest run's outcome can
-- still change independently, including from SKIPPED to FAILED.
--
-- == Safety ==============================================================
-- Additive and nullable. Old entries stay unknown because their latest outcome
-- cannot establish when they were first assessed.

ALTER TABLE "billing_run_entries" ADD COLUMN IF NOT EXISTS "firstAssessedOn" DATE;
