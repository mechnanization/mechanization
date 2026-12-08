-- 0133_citizen_credit_follows_merge
--
-- A credit follows its person through «دمج ملفين» (BF-83, found in BF-74;
-- the product owner's choice of 2026-12-08; docs/billing-charges-plan.md §2.4).
--
-- == What it is for ======================================================
--
-- 0131 made `citizen_credits` append-only: a trigger refuses every UPDATE. A
-- credit names the person it is owed to (`citizenId`), and «دمج ملفين» folds
-- one person's file into another's, moving the bills and charges with it. A
-- credit left on the folded file is stranded on a file nobody opens, so until
-- now the merge refused a file holding an open credit
-- (`MERGE_ABSORBED_HAS_CREDIT`).
--
-- The credit now moves: the merge, and its undo, re-point `citizenId`. Its
-- uses and the allocations that name it point at the credit's id, so they
-- follow it unchanged; the amounts, the source charge, the reason and who
-- raised it never change.
--
-- == The rule, in the database ===========================================
--
--   citizen_credits_no_update   an UPDATE that changes any column but
--                               `citizenId` is refused, as before. An UPDATE
--                               of `citizenId` alone passes. Everything else
--                               about a credit stays written once.
--
-- `citizen_credit_uses` is untouched: still append-only, every operation.
-- DELETE and TRUNCATE on `citizen_credits` are refused as before (their
-- triggers call `reject_credit_mutation`, which this file does not change).
--
-- == Safety ==============================================================
--
-- Relaxes one guard, narrowly; adds nothing and drops nothing a running build
-- uses. A build without the merge's carry never updates a credit, so the new
-- function never runs for it. Locks: the trigger swap holds SHARE ROW
-- EXCLUSIVE on `citizen_credits` to this file's commit; no row is rewritten.
-- No citizen row is read or written.

CREATE OR REPLACE FUNCTION reject_credit_change_but_owner() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'citizenId') IS DISTINCT FROM (to_jsonb(OLD) - 'citizenId') THEN
    RAISE EXCEPTION '% is append-only: only "citizenId" may change (a merge moving the credit)', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END
$$;
ALTER FUNCTION reject_credit_change_but_owner() SET search_path = pg_catalog;

DROP TRIGGER IF EXISTS "citizen_credits_no_update" ON "citizen_credits";
CREATE TRIGGER "citizen_credits_no_update"
  BEFORE UPDATE ON "citizen_credits"
  FOR EACH ROW EXECUTE FUNCTION reject_credit_change_but_owner();
