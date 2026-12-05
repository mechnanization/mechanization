-- 0130_fines
--
-- Violation fines, and the links that tell a fine's charge and a late penalty
-- apart from a fee (BF-40; decisions D9–D11 of 2026-12-01, S4 of 2026-12-03;
-- docs/billing-charges-plan.md §2.1, §7 and §8).
--
-- == What it is for ======================================================
--
-- «غرامة» is two things (D9). A **violation fine** is recorded by a clerk on
-- a reference (رقم محضر الضبط or a decision), approved by the manager, and
-- then owed like any charge, under its own revenue line, never penalised
-- (D10, D11). The **late penalty** of Law 60/1988 art. 109 is 2% a month on
-- what is unpaid of a charge, kept as one linked charge per charge (BF-42).
--
--   violation_types              the manager's list: names, legal basis, an
--                                optional default amount, the revenue line,
--                                active; switched off, never deleted.
--   violation_fines              one fine: the person, the type, the amount, the
--                                reference and its date, the violation's date,
--                                why, an optional property (unit or card, and
--                                its رقم العقار), PENDING_APPROVAL → APPROVED or
--                                CANCELLED with who and when, the «FIN-» number
--                                and the bill raised on approval, a retry key.
--   fee_charges."penaltyOfChargeId"
--                                on a LATE_PENALTY, the charge it penalises:
--                                one penalty per charge.
--   fee_charges."violationFineId"
--                                on a FINE, its fine: one charge per fine.
--
-- The «FIN-» book (S4) is a text kind in `document_counters` (0079), so it
-- needs no DDL: `DOCUMENT_PREFIX.FINE` comes with the code that approves (BF-41).
--
-- == The rules, in the database ==========================================
--
--   violation_types_nameAr_key        a name is used once.
--   violation_types_names_trimmed     names trimmed and not empty; so are the
--                                     legal basis and the revenue line when there.
--   violation_types_default_amount    > 0 when there.
--   violation_fines_amount            > 0.
--   violation_fines_reference         the reference trimmed and not empty (D10:
--                                     no fine without one); the reason too when there.
--   violation_fines_approval          approved by and at, together; an approved
--                                     fine has both, a pending one neither; the
--                                     number and the bill only once approved.
--   violation_fines_cancellation      cancelled by, at and why, together and
--                                     exactly on a CANCELLED fine; the reason
--                                     not blank.
--   violation_fines_number_key, _billId_key, _clientRequestId_key
--                                     unique.
--   fee_charges_penalty_link          the link exactly on a LATE_PENALTY, never
--                                     to itself.
--   fee_charges_fine_link             the link exactly on a FINE.
--   fee_charges_penaltyOfChargeId_key one penalty per charge.
--   fee_charges_violationFineId_key   one charge per fine.
--   fee_charges_penalty_guard         (trigger) a penalty is never on a penalty
--                                     or on a fine (art. 109 is on the fee; D11).
--
-- Keys: the citizen, the type, the recorder, approver and canceller, the unit
-- and the bill RESTRICT; the card SET NULL (the citizen form deletes a card it
-- removes; the fine keeps its رقم العقار). The two links on `fee_charges`
-- RESTRICT.
--
-- == Safety ==============================================================
--
-- Additive: two new tables, one enum type, two nullable columns on
-- `fee_charges` (0129), which holds no row on any database the code has not
-- written (no build writes it yet), so the CHECKs' scan is empty. Locks, held
-- to this file's commit: ACCESS EXCLUSIVE on `fee_charges` for the ADD
-- COLUMNs, CHECKs, keys and trigger; SHARE ROW EXCLUSIVE on the tables the
-- new keys point at. No citizen row is read or written. The build serving
-- production when this lands reads none of it. A rollback is a redeploy.
--
-- The trigger's function is pinned to `pg_catalog` and reaches `fee_charges`
-- through its own row's schema (TG_TABLE_SCHEMA), never `search_path`.
-- Catalog guards filter on CURRENT_SCHEMA() (see 0050). Idempotent. Written
-- unqualified: the migrator sets `search_path` to the tenant schema.

-- ════════════════════════════════  enum  ══════════════════════════════════

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'ViolationFineStatus' AND n.nspname = CURRENT_SCHEMA()
  ) THEN
    CREATE TYPE "ViolationFineStatus" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'CANCELLED');
  END IF;
END
$$;

-- ════════════════════════════════  tables  ════════════════════════════════

CREATE TABLE IF NOT EXISTS "violation_types" (
  "id"             UUID          NOT NULL DEFAULT gen_random_uuid(),
  "nameAr"         TEXT          NOT NULL,
  "nameEn"         TEXT,
  "legalBasis"     TEXT,
  "defaultAmount"  DECIMAL(14,2),
  "revenueArticle" TEXT,
  "isActive"       BOOLEAN       NOT NULL DEFAULT true,
  "sortOrder"      INTEGER       NOT NULL DEFAULT 100,
  "createdById"    UUID,
  "createdAt"      TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "violation_types_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "violation_fines" (
  "id"                 UUID                  NOT NULL DEFAULT gen_random_uuid(),
  "number"             TEXT,
  "citizenId"          UUID                  NOT NULL,
  "violationTypeId"    UUID                  NOT NULL,
  "amount"             DECIMAL(14,2)         NOT NULL,
  "currency"           TEXT                  NOT NULL DEFAULT 'LBP',
  "referenceNumber"    TEXT                  NOT NULL,
  "referenceDate"      DATE,
  "violationDate"      DATE                  NOT NULL,
  "reason"             TEXT,
  "unitId"             UUID,
  "propertyEntryId"    UUID,
  "propertyNumber"     TEXT,
  "status"             "ViolationFineStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
  "recordedById"       UUID                  NOT NULL,
  "recordedAt"         TIMESTAMPTZ(3)        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "approvedById"       UUID,
  "approvedAt"         TIMESTAMPTZ(3),
  "cancelledById"      UUID,
  "cancelledAt"        TIMESTAMPTZ(3),
  "cancellationReason" TEXT,
  "billId"             UUID,
  "clientRequestId"    UUID,
  "createdAt"          TIMESTAMP(3)          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"          TIMESTAMP(3)          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "violation_fines_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "fee_charges" ADD COLUMN IF NOT EXISTS "penaltyOfChargeId" UUID;
ALTER TABLE "fee_charges" ADD COLUMN IF NOT EXISTS "violationFineId" UUID;

-- ═════════════════════════  keys and checks  ══════════════════════════════

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT * FROM (VALUES
      ('violation_types', 'violation_types_createdById_fkey',
         'FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE'),
      ('violation_fines', 'violation_fines_citizenId_fkey',
         'FOREIGN KEY ("citizenId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('violation_fines', 'violation_fines_violationTypeId_fkey',
         'FOREIGN KEY ("violationTypeId") REFERENCES "violation_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('violation_fines', 'violation_fines_unitId_fkey',
         'FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('violation_fines', 'violation_fines_propertyEntryId_fkey',
         'FOREIGN KEY ("propertyEntryId") REFERENCES "property_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE'),
      ('violation_fines', 'violation_fines_recordedById_fkey',
         'FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('violation_fines', 'violation_fines_approvedById_fkey',
         'FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('violation_fines', 'violation_fines_cancelledById_fkey',
         'FOREIGN KEY ("cancelledById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('violation_fines', 'violation_fines_billId_fkey',
         'FOREIGN KEY ("billId") REFERENCES "citizen_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('fee_charges', 'fee_charges_penaltyOfChargeId_fkey',
         'FOREIGN KEY ("penaltyOfChargeId") REFERENCES "fee_charges"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('fee_charges', 'fee_charges_violationFineId_fkey',
         'FOREIGN KEY ("violationFineId") REFERENCES "violation_fines"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('violation_types', 'violation_types_names_trimmed',
         $c$CHECK ("nameAr" = btrim("nameAr") AND "nameAr" <> ''
                AND ("nameEn" IS NULL OR ("nameEn" = btrim("nameEn") AND "nameEn" <> ''))
                AND ("legalBasis" IS NULL OR ("legalBasis" = btrim("legalBasis") AND "legalBasis" <> ''))
                AND ("revenueArticle" IS NULL OR ("revenueArticle" = btrim("revenueArticle") AND "revenueArticle" <> '')))$c$),
      ('violation_types', 'violation_types_default_amount',
         $c$CHECK ("defaultAmount" IS NULL OR "defaultAmount" > 0)$c$),
      ('violation_fines', 'violation_fines_amount',
         $c$CHECK ("amount" > 0)$c$),
      ('violation_fines', 'violation_fines_reference',
         $c$CHECK ("referenceNumber" = btrim("referenceNumber") AND "referenceNumber" <> ''
                AND ("reason" IS NULL OR btrim("reason") <> '')
                AND ("propertyNumber" IS NULL OR ("propertyNumber" = btrim("propertyNumber") AND "propertyNumber" <> '')))$c$),
      ('violation_fines', 'violation_fines_approval',
         $c$CHECK (("approvedById" IS NULL) = ("approvedAt" IS NULL)
                AND ("status" <> 'APPROVED' OR "approvedAt" IS NOT NULL)
                AND ("status" <> 'PENDING_APPROVAL' OR "approvedAt" IS NULL)
                AND ("number" IS NULL OR "approvedAt" IS NOT NULL)
                AND ("billId" IS NULL OR "approvedAt" IS NOT NULL))$c$),
      ('violation_fines', 'violation_fines_cancellation',
         $c$CHECK (("status" = 'CANCELLED') = ("cancelledAt" IS NOT NULL)
                AND ("cancelledAt" IS NULL) = ("cancelledById" IS NULL)
                AND ("cancelledAt" IS NULL) = ("cancellationReason" IS NULL)
                AND ("cancellationReason" IS NULL OR btrim("cancellationReason") <> ''))$c$),
      ('fee_charges', 'fee_charges_penalty_link',
         $c$CHECK ((("kind" = 'LATE_PENALTY') = ("penaltyOfChargeId" IS NOT NULL))
                AND ("penaltyOfChargeId" IS NULL OR "penaltyOfChargeId" <> "id"))$c$),
      ('fee_charges', 'fee_charges_fine_link',
         $c$CHECK (("kind" = 'FINE') = ("violationFineId" IS NOT NULL))$c$)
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

-- ══════════════════════════════  indexes  ═════════════════════════════════

CREATE UNIQUE INDEX IF NOT EXISTS "violation_types_nameAr_key" ON "violation_types" ("nameAr");
CREATE INDEX IF NOT EXISTS "violation_types_createdById_idx" ON "violation_types" ("createdById");

CREATE UNIQUE INDEX IF NOT EXISTS "violation_fines_number_key" ON "violation_fines" ("number");
CREATE UNIQUE INDEX IF NOT EXISTS "violation_fines_billId_key" ON "violation_fines" ("billId");
CREATE UNIQUE INDEX IF NOT EXISTS "violation_fines_clientRequestId_key" ON "violation_fines" ("clientRequestId");
-- A person's fines; the queue waiting for the manager; a unit's and a card's
-- fines («براءة ذمة»); the keys' RESTRICT / SET NULL checks.
CREATE INDEX IF NOT EXISTS "violation_fines_citizenId_status_idx" ON "violation_fines" ("citizenId", "status");
CREATE INDEX IF NOT EXISTS "violation_fines_status_recordedAt_idx" ON "violation_fines" ("status", "recordedAt");
CREATE INDEX IF NOT EXISTS "violation_fines_violationTypeId_idx" ON "violation_fines" ("violationTypeId");
CREATE INDEX IF NOT EXISTS "violation_fines_unitId_idx" ON "violation_fines" ("unitId");
CREATE INDEX IF NOT EXISTS "violation_fines_propertyEntryId_idx" ON "violation_fines" ("propertyEntryId");
CREATE INDEX IF NOT EXISTS "violation_fines_recordedById_idx" ON "violation_fines" ("recordedById");
CREATE INDEX IF NOT EXISTS "violation_fines_approvedById_idx" ON "violation_fines" ("approvedById");
CREATE INDEX IF NOT EXISTS "violation_fines_cancelledById_idx" ON "violation_fines" ("cancelledById");

CREATE UNIQUE INDEX IF NOT EXISTS "fee_charges_penaltyOfChargeId_key" ON "fee_charges" ("penaltyOfChargeId");
CREATE UNIQUE INDEX IF NOT EXISTS "fee_charges_violationFineId_key" ON "fee_charges" ("violationFineId");

-- ══════════════════════════════  trigger  ═════════════════════════════════

-- Art. 109's penalty is on a fee: never on a penalty (no compounding, plan §8)
-- and never on a fine (D11). The penalised charge is another row, so a CHECK
-- cannot say it.
CREATE OR REPLACE FUNCTION guard_fee_charge_penalty() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target_kind TEXT;
BEGIN
  IF NEW."penaltyOfChargeId" IS NULL THEN
    RETURN NEW;
  END IF;
  EXECUTE format('SELECT "kind"::text FROM %I."fee_charges" WHERE "id" = $1', TG_TABLE_SCHEMA)
    INTO target_kind USING NEW."penaltyOfChargeId";
  IF target_kind IN ('LATE_PENALTY', 'FINE') THEN
    RAISE EXCEPTION 'fee charge %: a late penalty is never on a % charge', NEW."id", target_kind
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
ALTER FUNCTION guard_fee_charge_penalty() SET search_path = pg_catalog;

DROP TRIGGER IF EXISTS "fee_charges_penalty_guard" ON "fee_charges";
CREATE TRIGGER "fee_charges_penalty_guard"
  BEFORE INSERT OR UPDATE OF "penaltyOfChargeId" ON "fee_charges"
  FOR EACH ROW EXECUTE FUNCTION guard_fee_charge_penalty();
