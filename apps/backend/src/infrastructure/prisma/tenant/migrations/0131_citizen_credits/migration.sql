-- 0131_citizen_credits
--
-- Credits on a person's file (BF-74; decision S7 of 2026-12-03, and the
-- product owner's two answers of 2026-12-06; docs/billing-charges-plan.md §2.1
-- and §2.4).
--
-- == What it is for ======================================================
--
-- A correction or an accepted appeal can lower a charge that has already been
-- paid. The difference is the person's money: it stays in the municipality's
-- safe and is owed back to them, used against their next charges, or paid out
-- in cash only by a voucher the manager approves (S7).
--
-- The product owner's choice (2026-12-06): the excess **moves off the bill**.
-- Lowering a paid 100,000 charge to 60,000 lowers the charge, the bill's
-- amount and the bill's paidAmount by 40,000 together, through one negative
-- allocation that names the credit it fed. So a bill's allocations still sum to
-- its paidAmount (BF-13's invariant) and paidAmount never exceeds amount. The
-- money never leaves the safe, so no treasury entry is written.
--
--   citizen_credits        one credit: the person, the amount, the currency,
--                          the charge it came from and what that charge was
--                          lowered from and to, why, who, when.
--   citizen_credit_uses    what became of it: APPLIED to a later charge (an
--                          allocation with no receipt), or REFUNDED by an
--                          expense voucher. A use is never edited; one taken
--                          back is an opposing row. A credit's balance is its
--                          amount less its live uses.
--   payment_allocations    gains the two sources a receipt is not:
--     "creditId"           the negative row that moved paid money off a
--                          lowered charge into that credit;
--     "creditUseId"        the positive row that paid a charge from a credit.
--                          "paymentTransactionId" becomes nullable for them.
--   expense_categories     «ردّ رصيد دائن» (CREDIT_REFUNDS), the refund
--                          voucher's own category, reserved to its path.
--
-- == The rules, in the database ==========================================
--
--   citizen_credits_amount            > 0.
--   citizen_credits_lowered           0 ≤ to < from, and from − to ≥ amount
--                                     (the credit is never more than the
--                                     charge lost).
--   citizen_credits_reason            trimmed and not empty.
--   citizen_credits_no_update/delete/truncate
--                                     (triggers) append-only.
--   citizen_credit_uses_kind          an APPLIED use names a charge and no
--                                     voucher; a REFUNDED use a voucher and no
--                                     charge.
--   citizen_credit_uses_sign          a use is > 0 with no reversal; a reversal
--                                     is < 0. One reversal per use (unique).
--   citizen_credit_uses_clientRequestId_key
--                                     a retry key is used once.
--   citizen_credit_uses_no_update/delete/truncate
--                                     (triggers) append-only.
--   payment_allocations_source        exactly one source: a receipt, a credit
--                                     (the move off a lowered charge, < 0) or
--                                     a credit use (> 0).
--   payment_allocations_sign          rewritten to admit the two new sources;
--                                     a receipt's rows read exactly as before.
--   payment_allocations_creditId_key, _creditUseId_key
--                                     one allocation per credit, per use.
--
-- What a key cannot say — a credit's live uses never exceed its amount — is the
-- service's, under the person's credit lock (`<schema>:citizen-credit:<id>`).
--
-- Keys: the person, the charge, the voucher, the recorder RESTRICT (who is owed
-- money, and why, is never lost).
--
-- == Safety ==============================================================
--
-- Additive. Two new tables; on `payment_allocations` two nullable columns, a
-- NOT NULL dropped and one CHECK replaced by a wider one that every existing
-- row satisfies (each has a receipt and the old sign rule); one seeded category.
-- Locks, held to this file's commit: ACCESS EXCLUSIVE on `payment_allocations`
-- for the ALTERs and the CHECKs' scan. `payment_allocations` is empty on
-- production (no notice bill has been raised there; BF-71 re-counts), so the
-- file runs in well under a second. No citizen row is read or rewritten.
--
-- The build serving production when this lands writes allocations with a
-- receipt and the old sign, which the new CHECKs accept, and never reads the
-- new tables or columns. A rollback is a redeploy.
--
-- Catalog guards filter on CURRENT_SCHEMA() (see 0050). Idempotent. Written
-- unqualified: the migrator sets `search_path` to the tenant schema.

-- ════════════════════════════════  enums  ═════════════════════════════════

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'CitizenCreditUseKind' AND n.nspname = CURRENT_SCHEMA()
  ) THEN
    CREATE TYPE "CitizenCreditUseKind" AS ENUM ('APPLIED', 'REFUNDED');
  END IF;
END
$$;

-- ════════════════════════════════  tables  ════════════════════════════════

CREATE TABLE IF NOT EXISTS "citizen_credits" (
  "id"                 UUID          NOT NULL DEFAULT gen_random_uuid(),
  "citizenId"          UUID          NOT NULL,
  "amount"             DECIMAL(14,2) NOT NULL,
  "currency"           TEXT          NOT NULL DEFAULT 'LBP',
  "sourceChargeId"     UUID          NOT NULL,
  "chargeAmountBefore" DECIMAL(14,2) NOT NULL,
  "chargeAmountAfter"  DECIMAL(14,2) NOT NULL,
  "reason"             TEXT          NOT NULL,
  "raisedById"         UUID          NOT NULL,
  "createdAt"          TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "citizen_credits_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "citizen_credit_uses" (
  "id"               UUID                   NOT NULL DEFAULT gen_random_uuid(),
  "creditId"         UUID                   NOT NULL,
  "kind"             "CitizenCreditUseKind" NOT NULL,
  "amount"           DECIMAL(14,2)          NOT NULL,
  "chargeId"         UUID,
  "expenseVoucherId" UUID,
  "reversalOfId"     UUID,
  "clientRequestId"  TEXT,
  "recordedById"     UUID,
  "createdAt"        TIMESTAMP(3)           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "citizen_credit_uses_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "payment_allocations" ADD COLUMN IF NOT EXISTS "creditId" UUID;
ALTER TABLE "payment_allocations" ADD COLUMN IF NOT EXISTS "creditUseId" UUID;
ALTER TABLE "payment_allocations" ALTER COLUMN "paymentTransactionId" DROP NOT NULL;

-- The old sign rule spoke of receipts only; its successor below says the same
-- of them and admits the two credit rows.
ALTER TABLE "payment_allocations" DROP CONSTRAINT IF EXISTS "payment_allocations_sign";

-- ═════════════════════════  keys and CHECKs  ══════════════════════════════

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT * FROM (VALUES
      ('citizen_credits', 'citizen_credits_citizenId_fkey',
         'FOREIGN KEY ("citizenId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('citizen_credits', 'citizen_credits_sourceChargeId_fkey',
         'FOREIGN KEY ("sourceChargeId") REFERENCES "fee_charges"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('citizen_credits', 'citizen_credits_raisedById_fkey',
         'FOREIGN KEY ("raisedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('citizen_credit_uses', 'citizen_credit_uses_creditId_fkey',
         'FOREIGN KEY ("creditId") REFERENCES "citizen_credits"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('citizen_credit_uses', 'citizen_credit_uses_chargeId_fkey',
         'FOREIGN KEY ("chargeId") REFERENCES "fee_charges"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('citizen_credit_uses', 'citizen_credit_uses_expenseVoucherId_fkey',
         'FOREIGN KEY ("expenseVoucherId") REFERENCES "expense_vouchers"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('citizen_credit_uses', 'citizen_credit_uses_reversalOfId_fkey',
         'FOREIGN KEY ("reversalOfId") REFERENCES "citizen_credit_uses"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('citizen_credit_uses', 'citizen_credit_uses_recordedById_fkey',
         'FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('payment_allocations', 'payment_allocations_creditId_fkey',
         'FOREIGN KEY ("creditId") REFERENCES "citizen_credits"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('payment_allocations', 'payment_allocations_creditUseId_fkey',
         'FOREIGN KEY ("creditUseId") REFERENCES "citizen_credit_uses"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('citizen_credits', 'citizen_credits_amount',
         $c$CHECK ("amount" > 0)$c$),
      ('citizen_credits', 'citizen_credits_lowered',
         $c$CHECK ("chargeAmountAfter" >= 0 AND "chargeAmountAfter" < "chargeAmountBefore"
                AND "chargeAmountBefore" - "chargeAmountAfter" >= "amount")$c$),
      ('citizen_credits', 'citizen_credits_reason',
         $c$CHECK ("reason" = btrim("reason") AND "reason" <> '')$c$),
      ('citizen_credit_uses', 'citizen_credit_uses_kind',
         $c$CHECK (("kind" = 'APPLIED' AND "chargeId" IS NOT NULL AND "expenseVoucherId" IS NULL)
                OR ("kind" = 'REFUNDED' AND "expenseVoucherId" IS NOT NULL AND "chargeId" IS NULL))$c$),
      ('citizen_credit_uses', 'citizen_credit_uses_sign',
         $c$CHECK (("reversalOfId" IS NULL AND "amount" > 0) OR ("reversalOfId" IS NOT NULL AND "amount" < 0))$c$),
      ('payment_allocations', 'payment_allocations_source',
         $c$CHECK (num_nonnulls("paymentTransactionId", "creditId", "creditUseId") = 1)$c$),
      ('payment_allocations', 'payment_allocations_sign',
         $c$CHECK (("paymentTransactionId" IS NOT NULL
                   AND (("reversalOfId" IS NULL AND "amount" > 0) OR ("reversalOfId" IS NOT NULL AND "amount" < 0)))
                OR ("creditId" IS NOT NULL AND "reversalOfId" IS NULL AND "amount" < 0)
                OR ("creditUseId" IS NOT NULL AND "amount" <> 0))$c$)
    ) AS t(tbl, name, definition)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint k JOIN pg_namespace n ON n.oid = k.connamespace
      WHERE k.conname = c.name AND n.nspname = CURRENT_SCHEMA()
    ) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s', c.tbl, c.name, c.definition);
    END IF;
  END LOOP;
END
$$;

-- ═══════════════════════════════  indexes  ════════════════════════════════

CREATE INDEX IF NOT EXISTS "citizen_credits_citizenId_idx" ON "citizen_credits" ("citizenId");
CREATE INDEX IF NOT EXISTS "citizen_credits_sourceChargeId_idx" ON "citizen_credits" ("sourceChargeId");
CREATE INDEX IF NOT EXISTS "citizen_credits_raisedById_idx" ON "citizen_credits" ("raisedById");
CREATE INDEX IF NOT EXISTS "citizen_credit_uses_creditId_idx" ON "citizen_credit_uses" ("creditId");
CREATE INDEX IF NOT EXISTS "citizen_credit_uses_chargeId_idx" ON "citizen_credit_uses" ("chargeId");
CREATE INDEX IF NOT EXISTS "citizen_credit_uses_expenseVoucherId_idx" ON "citizen_credit_uses" ("expenseVoucherId");
CREATE INDEX IF NOT EXISTS "citizen_credit_uses_recordedById_idx" ON "citizen_credit_uses" ("recordedById");
CREATE UNIQUE INDEX IF NOT EXISTS "citizen_credit_uses_reversalOfId_key" ON "citizen_credit_uses" ("reversalOfId");
CREATE UNIQUE INDEX IF NOT EXISTS "citizen_credit_uses_clientRequestId_key" ON "citizen_credit_uses" ("clientRequestId");
CREATE UNIQUE INDEX IF NOT EXISTS "payment_allocations_creditId_key" ON "payment_allocations" ("creditId");
CREATE UNIQUE INDEX IF NOT EXISTS "payment_allocations_creditUseId_key" ON "payment_allocations" ("creditUseId");

-- ═════════════════════════════  append-only  ══════════════════════════════

CREATE OR REPLACE FUNCTION reject_credit_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only (attempted %)', TG_TABLE_NAME, TG_OP;
END
$$;
ALTER FUNCTION reject_credit_mutation() SET search_path = pg_catalog;

DROP TRIGGER IF EXISTS "citizen_credits_no_update" ON "citizen_credits";
CREATE TRIGGER "citizen_credits_no_update"
  BEFORE UPDATE ON "citizen_credits"
  FOR EACH ROW EXECUTE FUNCTION reject_credit_mutation();
DROP TRIGGER IF EXISTS "citizen_credits_no_delete" ON "citizen_credits";
CREATE TRIGGER "citizen_credits_no_delete"
  BEFORE DELETE ON "citizen_credits"
  FOR EACH ROW EXECUTE FUNCTION reject_credit_mutation();
DROP TRIGGER IF EXISTS "citizen_credits_no_truncate" ON "citizen_credits";
CREATE TRIGGER "citizen_credits_no_truncate"
  BEFORE TRUNCATE ON "citizen_credits"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_append_only_truncate();

DROP TRIGGER IF EXISTS "citizen_credit_uses_no_update" ON "citizen_credit_uses";
CREATE TRIGGER "citizen_credit_uses_no_update"
  BEFORE UPDATE ON "citizen_credit_uses"
  FOR EACH ROW EXECUTE FUNCTION reject_credit_mutation();
DROP TRIGGER IF EXISTS "citizen_credit_uses_no_delete" ON "citizen_credit_uses";
CREATE TRIGGER "citizen_credit_uses_no_delete"
  BEFORE DELETE ON "citizen_credit_uses"
  FOR EACH ROW EXECUTE FUNCTION reject_credit_mutation();
DROP TRIGGER IF EXISTS "citizen_credit_uses_no_truncate" ON "citizen_credit_uses";
CREATE TRIGGER "citizen_credit_uses_no_truncate"
  BEFORE TRUNCATE ON "citizen_credit_uses"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_append_only_truncate();

-- ══════════════════════════  the refund's category  ═══════════════════════
--
-- Seeded by `key` as 0074 seeds the rest, so a renamed one keeps its wording.

INSERT INTO "expense_categories" ("key", "name", "sortOrder")
SELECT 'CREDIT_REFUNDS', 'ردّ رصيد دائن', 95
 WHERE NOT EXISTS (
   SELECT 1 FROM "expense_categories" c WHERE c."key" = 'CREDIT_REFUNDS'
 );
