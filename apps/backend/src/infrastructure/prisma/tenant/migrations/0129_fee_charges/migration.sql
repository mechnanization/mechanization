-- 0129_fee_charges
--
-- Unit charges and the allocations that settle them (BF-10; decisions D13–D16
-- of 2026-12-01, S6 of 2026-12-03; docs/billing-charges-plan.md §2.1 and §10).
--
-- == What it is for ======================================================
--
-- A bill (`citizen_payments`) is one row per person, notice and period, and
-- the units it charges are text lines in its `assessment` JSON. So nothing
-- records that a unit was charged for a period (a flat sold or re-let
-- mid-period is charged again, audit finding 2), a part payment cannot be
-- traced to a flat, and «المستحق على عقار» estimates. The atom becomes a
-- charge: one unit × one fee type × one period, naming who is liable.
--
--   fee_charges           one row per unit (or none, for a person's FLAT
--                         charge), fee type, period and liable person, with
--                         the person's part (D16), its amount, the snapshot it
--                         was raised on, and the bill that groups it.
--   payment_allocations   which receipt paid how much of which charge.
--                         Append-only; a reversal is an opposing row.
--   citizen_payments."billSequence"
--                         1 for a person's first bill of a notice and period,
--                         2, 3… for a supplementary bill raised later in the
--                         same period (D7). The unique key gains it.
--
-- A charge's unit is keyed (S6) `unit:<census unit>`, else `line:<card line>`,
-- else `card:<card>`; a person-level charge has no key. The planner writes the
-- key; a person never does.
--
-- == The rules, in the database ==========================================
--
--   fee_charges_unit_type_period_key     a person is charged for a unit once
--   fee_charges_unit_notice_period_key   per fee type and period (by notice,
--                                        for an old notice with no type),
--                                        across notices; a cancelled charge
--                                        frees its place.
--   fee_charges_person_type_period_key   a person-level charge (FLAT) once per
--   fee_charges_person_notice_period_key person, fee type and period.
--   fee_charges_amount_not_negative      an amount is ≥ 0.
--   fee_charges_part                     0 < numerator ≤ denominator.
--   fee_charges_unit_key_shape           a key is unit:/line:/card: + a uuid.
--   fee_charges_unit_key_names_unit      a `unit:` key names `unitId`, and a
--                                        unit is never keyed any other way.
--   fee_charges_person_level_has_no_unit a person-level charge carries no unit,
--                                        card or line.
--   fee_charges_notice_kinds             a PERIODIC or SUPPLEMENTARY charge has
--                                        a notice.
--   fee_charges_supplementary            a cause exactly on a SUPPLEMENTARY
--                                        charge; months 1–12, only with a cause.
--   payment_allocations_sign             money in is > 0 with no reversal; a
--                                        reversal is < 0.
--   payment_allocations_no_update/delete/truncate
--                                        (triggers) append-only, as the ledger.
--   citizen_payments_bill_sequence       ≥ 1.
--
-- The rule a key cannot say — a unit's parts for a fee type and period add up
-- to 1, and once any part exists nobody new is charged for it (D14) — is the
-- planner's, under a per-unit advisory lock (plan §2.1).
--
-- Keys: the census unit RESTRICT (as `unit_fee_exemptions`), the fee type and
-- the notice RESTRICT (never deleted), the bill RESTRICT, the liable person
-- RESTRICT (D15: who owes it never changes). The card and the card line SET
-- NULL: the citizen form deletes a card it removes, and the charge keeps its
-- key and its snapshot.
--
-- == The bill's unique key ===============================================
--
-- `citizen_payments_citizenId_feeNoticeId_periodKey_key` (0010) becomes
-- `citizen_payments_citizen_notice_period_sequence_key`. The
-- build serving production when this lands writes no sequence, so every bill
-- it raises is 1 and the new key refuses exactly what the old one refused: its
-- `createMany … skipDuplicates` keeps its guarantee. The old index is dropped
-- after the new one exists, in this file's transaction. No row changes.
--
-- == Safety ==============================================================
--
-- Additive: two new tables, one column with a constant default (catalogue
-- only, no rewrite), and one unique index replaced by a wider one over the
-- same rows. Locks, held to this file's commit (docs/database.md, "How tenant
-- migrations run"): ACCESS EXCLUSIVE on `citizen_payments` for the ADD
-- COLUMN, the CHECK's scan and the index swap; SHARE ROW EXCLUSIVE on the
-- tables the new keys point at. `citizen_payments` holds 0 notice bills on
-- production (the user, 2026-12-01; BF-71 re-counts) and some hundreds of
-- one-off and «ARR-» bills, so the file runs in well under a second. No
-- citizen row is read or rewritten.
--
-- The build serving production when this lands never reads the new tables or
-- the column. A rollback is a redeploy.
--
-- Catalog guards filter on CURRENT_SCHEMA() (see 0050). Idempotent. Written
-- unqualified: the migrator sets `search_path` to the tenant schema.

-- ════════════════════════════════  enums  ═════════════════════════════════

DO $$
DECLARE
  item RECORD;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('FeeChargeKind', $q$('PERIODIC', 'SUPPLEMENTARY', 'DIRECT', 'FINE', 'LATE_PENALTY')$q$),
      ('FeeChargeStatus', $q$('OPEN', 'PAID', 'CANCELLED', 'WRITTEN_OFF')$q$),
      ('FeeChargeCause', $q$('BILLABLE_BEFORE_PERIOD', 'BEGAN_IN_PERIOD')$q$)
    ) AS t(name, labels)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_type t
      JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE t.typname = item.name AND n.nspname = CURRENT_SCHEMA()
    ) THEN
      EXECUTE format('CREATE TYPE %I AS ENUM %s', item.name, item.labels);
    END IF;
  END LOOP;
END
$$;

-- ════════════════════════════════  tables  ════════════════════════════════

CREATE TABLE IF NOT EXISTS "fee_charges" (
  "id"              UUID              NOT NULL DEFAULT gen_random_uuid(),
  "kind"            "FeeChargeKind"   NOT NULL,
  "feeTypeId"       UUID,
  "feeNoticeId"     UUID,
  "periodKey"       TEXT              NOT NULL,
  "unitKey"         TEXT,
  "unitId"          UUID,
  "propertyEntryId" UUID,
  "buildingUnitId"  UUID,
  "liableCitizenId" UUID              NOT NULL,
  "partNumerator"   INTEGER           NOT NULL DEFAULT 1,
  "partDenominator" INTEGER           NOT NULL DEFAULT 1,
  "amount"          DECIMAL(14,2)     NOT NULL,
  "currency"        TEXT              NOT NULL DEFAULT 'LBP',
  "line"            JSONB,
  "billId"          UUID              NOT NULL,
  "status"          "FeeChargeStatus" NOT NULL DEFAULT 'OPEN',
  "cause"           "FeeChargeCause",
  "monthsCharged"   INTEGER,
  "raisedAt"        TIMESTAMPTZ(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "raisedById"      UUID,
  "createdAt"       TIMESTAMP(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fee_charges_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "payment_allocations" (
  "id"                   UUID          NOT NULL DEFAULT gen_random_uuid(),
  "paymentTransactionId" UUID          NOT NULL,
  "chargeId"             UUID          NOT NULL,
  "amount"               DECIMAL(14,2) NOT NULL,
  "reversalOfId"         UUID,
  "createdAt"            TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "citizen_payments" ADD COLUMN IF NOT EXISTS "billSequence" INTEGER NOT NULL DEFAULT 1;

-- ═════════════════════════  keys and checks  ══════════════════════════════

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT * FROM (VALUES
      ('fee_charges', 'fee_charges_feeTypeId_fkey',
         'FOREIGN KEY ("feeTypeId") REFERENCES "fee_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('fee_charges', 'fee_charges_feeNoticeId_fkey',
         'FOREIGN KEY ("feeNoticeId") REFERENCES "fee_notices"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('fee_charges', 'fee_charges_unitId_fkey',
         'FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('fee_charges', 'fee_charges_propertyEntryId_fkey',
         'FOREIGN KEY ("propertyEntryId") REFERENCES "property_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE'),
      ('fee_charges', 'fee_charges_buildingUnitId_fkey',
         'FOREIGN KEY ("buildingUnitId") REFERENCES "building_units"("id") ON DELETE SET NULL ON UPDATE CASCADE'),
      ('fee_charges', 'fee_charges_liableCitizenId_fkey',
         'FOREIGN KEY ("liableCitizenId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('fee_charges', 'fee_charges_billId_fkey',
         'FOREIGN KEY ("billId") REFERENCES "citizen_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('fee_charges', 'fee_charges_raisedById_fkey',
         'FOREIGN KEY ("raisedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('payment_allocations', 'payment_allocations_paymentTransactionId_fkey',
         'FOREIGN KEY ("paymentTransactionId") REFERENCES "payment_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('payment_allocations', 'payment_allocations_chargeId_fkey',
         'FOREIGN KEY ("chargeId") REFERENCES "fee_charges"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('payment_allocations', 'payment_allocations_reversalOfId_fkey',
         'FOREIGN KEY ("reversalOfId") REFERENCES "payment_allocations"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('fee_charges', 'fee_charges_amount_not_negative',
         $c$CHECK ("amount" >= 0)$c$),
      ('fee_charges', 'fee_charges_part',
         $c$CHECK ("partNumerator" > 0 AND "partNumerator" <= "partDenominator")$c$),
      ('fee_charges', 'fee_charges_unit_key_shape',
         $c$CHECK ("unitKey" IS NULL OR "unitKey" ~ '^(unit|line|card):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')$c$),
      ('fee_charges', 'fee_charges_unit_key_names_unit',
         $c$CHECK (("unitId" IS NULL AND ("unitKey" IS NULL OR "unitKey" NOT LIKE 'unit:%'))
                OR ("unitId" IS NOT NULL AND "unitKey" IS NOT DISTINCT FROM 'unit:' || "unitId"::text))$c$),
      ('fee_charges', 'fee_charges_person_level_has_no_unit',
         $c$CHECK ("unitKey" IS NOT NULL
                OR ("unitId" IS NULL AND "propertyEntryId" IS NULL AND "buildingUnitId" IS NULL))$c$),
      ('fee_charges', 'fee_charges_notice_kinds',
         $c$CHECK ("kind" NOT IN ('PERIODIC', 'SUPPLEMENTARY') OR "feeNoticeId" IS NOT NULL)$c$),
      ('fee_charges', 'fee_charges_supplementary',
         $c$CHECK ((("kind" = 'SUPPLEMENTARY') = ("cause" IS NOT NULL))
                AND ("monthsCharged" IS NULL OR ("cause" IS NOT NULL AND "monthsCharged" BETWEEN 1 AND 12)))$c$),
      ('payment_allocations', 'payment_allocations_sign',
         $c$CHECK (("reversalOfId" IS NULL AND "amount" > 0) OR ("reversalOfId" IS NOT NULL AND "amount" < 0))$c$),
      ('citizen_payments', 'citizen_payments_bill_sequence',
         $c$CHECK ("billSequence" >= 1)$c$)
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

-- Once per unit, fee type (or, for an old notice with no type, notice) and
-- period, per person (D6, D14). Partial, so Prisma cannot express them.
CREATE UNIQUE INDEX IF NOT EXISTS "fee_charges_unit_type_period_key"
  ON "fee_charges" ("unitKey", "feeTypeId", "periodKey", "liableCitizenId")
  WHERE "kind" IN ('PERIODIC', 'SUPPLEMENTARY') AND "status" <> 'CANCELLED'
    AND "unitKey" IS NOT NULL AND "feeTypeId" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "fee_charges_unit_notice_period_key"
  ON "fee_charges" ("unitKey", "feeNoticeId", "periodKey", "liableCitizenId")
  WHERE "kind" IN ('PERIODIC', 'SUPPLEMENTARY') AND "status" <> 'CANCELLED'
    AND "unitKey" IS NOT NULL AND "feeTypeId" IS NULL;
-- A person-level charge (FLAT) once per person, fee type (or notice) and period.
CREATE UNIQUE INDEX IF NOT EXISTS "fee_charges_person_type_period_key"
  ON "fee_charges" ("liableCitizenId", "feeTypeId", "periodKey")
  WHERE "kind" IN ('PERIODIC', 'SUPPLEMENTARY') AND "status" <> 'CANCELLED'
    AND "unitKey" IS NULL AND "feeTypeId" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "fee_charges_person_notice_period_key"
  ON "fee_charges" ("liableCitizenId", "feeNoticeId", "periodKey")
  WHERE "kind" IN ('PERIODIC', 'SUPPLEMENTARY') AND "status" <> 'CANCELLED'
    AND "unitKey" IS NULL AND "feeTypeId" IS NULL;

-- The keys' RESTRICT / SET NULL checks, and the readers: a bill's charges, a
-- person's open charges, a unit's charges («براءة ذمة», the planner's
-- `alreadyCharged`), a notice's charges in a period.
CREATE INDEX IF NOT EXISTS "fee_charges_billId_idx" ON "fee_charges" ("billId");
CREATE INDEX IF NOT EXISTS "fee_charges_liableCitizenId_status_idx" ON "fee_charges" ("liableCitizenId", "status");
CREATE INDEX IF NOT EXISTS "fee_charges_unitKey_periodKey_idx" ON "fee_charges" ("unitKey", "periodKey");
CREATE INDEX IF NOT EXISTS "fee_charges_unitId_idx" ON "fee_charges" ("unitId");
CREATE INDEX IF NOT EXISTS "fee_charges_propertyEntryId_idx" ON "fee_charges" ("propertyEntryId");
CREATE INDEX IF NOT EXISTS "fee_charges_buildingUnitId_idx" ON "fee_charges" ("buildingUnitId");
CREATE INDEX IF NOT EXISTS "fee_charges_feeNoticeId_periodKey_idx" ON "fee_charges" ("feeNoticeId", "periodKey");
CREATE INDEX IF NOT EXISTS "fee_charges_feeTypeId_periodKey_idx" ON "fee_charges" ("feeTypeId", "periodKey");
CREATE INDEX IF NOT EXISTS "fee_charges_raisedById_idx" ON "fee_charges" ("raisedById");

-- A receipt allocates to a charge once; a reversal reverses an allocation once.
CREATE UNIQUE INDEX IF NOT EXISTS "payment_allocations_paymentTransactionId_chargeId_key"
  ON "payment_allocations" ("paymentTransactionId", "chargeId");
CREATE UNIQUE INDEX IF NOT EXISTS "payment_allocations_reversalOfId_key"
  ON "payment_allocations" ("reversalOfId");
CREATE INDEX IF NOT EXISTS "payment_allocations_chargeId_idx" ON "payment_allocations" ("chargeId");

-- The bill's key gains the sequence; the old one goes once the new one stands.
CREATE UNIQUE INDEX IF NOT EXISTS "citizen_payments_citizen_notice_period_sequence_key"
  ON "citizen_payments" ("citizenId", "feeNoticeId", "periodKey", "billSequence");
DROP INDEX IF EXISTS "citizen_payments_citizenId_feeNoticeId_periodKey_key";

-- ══════════════════════════════  triggers  ════════════════════════════════

-- Append-only, as `payment_transactions` (0017): a correction is an opposing
-- row with its own receipt, never an edit. Its own function, so the error names
-- this table.
CREATE OR REPLACE FUNCTION reject_allocation_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'payment_allocations is append-only (attempted %)', TG_OP;
END
$$;
ALTER FUNCTION reject_allocation_mutation() SET search_path = pg_catalog;

DROP TRIGGER IF EXISTS "payment_allocations_no_update" ON "payment_allocations";
CREATE TRIGGER "payment_allocations_no_update"
  BEFORE UPDATE ON "payment_allocations"
  FOR EACH ROW EXECUTE FUNCTION reject_allocation_mutation();

DROP TRIGGER IF EXISTS "payment_allocations_no_delete" ON "payment_allocations";
CREATE TRIGGER "payment_allocations_no_delete"
  BEFORE DELETE ON "payment_allocations"
  FOR EACH ROW EXECUTE FUNCTION reject_allocation_mutation();

-- 0103's TRUNCATE guard, in the file that creates the table (docs/database.md).
DROP TRIGGER IF EXISTS "payment_allocations_no_truncate" ON "payment_allocations";
CREATE TRIGGER "payment_allocations_no_truncate"
  BEFORE TRUNCATE ON "payment_allocations"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_append_only_truncate();
