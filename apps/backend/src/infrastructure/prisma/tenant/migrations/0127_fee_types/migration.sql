-- 0127_fee_types
--
-- «أنواع الرسوم» — the fees a municipality bills, as a managed list (BF-27;
-- decision D6 of 2026-12-01, S5 of 2026-12-03; docs/billing-charges-plan.md
-- §2.1 and §6), and the fee type a notice is issued for.
--
-- == What it is for ======================================================
--
-- A fee's name is the notice's free `title`, so nothing records its legal
-- basis, who bears it by law, whether art. 109's late penalty applies, or the
-- budget line it reports under, and two notices of one fee can charge one unit
-- twice in a period. The charge rows (BF-10) key "once per period" on a fee
-- type, and the catalogue screen (BF-28) manages the list.
--
--   fee_types                 "nameAr" (unique), "nameEn", "legalBasis" (text,
--                             as the law is cited: «القانون 60/1988، المادة 79»),
--                             "frequency" (one per type, S5), "defaultBearer",
--                             "defaultBasis" (NULL: the clerk picks it on the
--                             notice), "lateFeeApplies" (art. 109),
--                             "revenueArticle" (باب وبند الموازنة, NULL until
--                             the municipality enters it), "isSystem",
--                             "isActive", "sortOrder", who created it and when.
--   fee_notices."feeTypeId"   the type a notice was issued for. NULL on every
--                             notice before this file, which bills exactly as
--                             it did; required on new notices by the API (BF-29).
--
-- == The rules, in the database ==========================================
--
--   fee_types_nameAr_key               a name is used once.
--   fee_types_names_trimmed            names are trimmed and not empty; so are
--                                      the legal basis and the revenue article
--                                      when present.
--   fee_types_system_has_no_author     a system row was made by this file.
--   fee_types_guard                    (trigger) a system row stays one and a
--                                      custom row never becomes one; a type a
--                                      notice was issued for keeps its
--                                      frequency (S5: once per period has one
--                                      meaning per type).
--   fee_notices_feeTypeId_fkey         RESTRICT: a type a notice uses is never
--                                      deleted under it. Types are switched
--                                      off, never deleted.
--
-- == The seeded types ====================================================
--
-- Two system rows, the occupant fees of Law 60/1988 whose articles are on
-- record (docs/open-decisions.md §32.3; `feeBearerHint` in shared labels.ts):
--
--   القيمة التأجيرية                 arts. 3 and 4: yearly, on the occupant.
--   رسم صيانة الأرصفة والمجارير      art. 79: yearly, on the occupant.
--
-- No rate, basis or budget line is seeded: those come from the municipality.
-- The plan's third, «رسم النظافة», has no article on record and is not seeded;
-- the manager adds it, and the rest, from the screen.
--
-- == Safety ==============================================================
--
-- Additive: a new table and a nullable column. Locks, held to this file's
-- commit (docs/database.md, "How tenant migrations run"): ACCESS EXCLUSIVE on
-- `fee_notices` for the ADD COLUMN (catalogue only, no rewrite), the foreign
-- key (validated against a column that is NULL on every row) and the index;
-- `fee_notices` holds a handful of rows per municipality (0 notices issued on
-- production, 2026-12-03). No citizen row is read or written.
--
-- The build serving production when this lands never reads the table or the
-- column and keeps working. A rollback is a redeploy.
--
-- The trigger's function is pinned to `pg_catalog` and reaches `fee_notices`
-- through its own row's schema (TG_TABLE_SCHEMA), never `search_path`. Catalog
-- guards filter on CURRENT_SCHEMA() (see 0050). Idempotent. Written
-- unqualified: the migrator sets `search_path` to the tenant schema.

-- ═══════════════════════════════  table  ══════════════════════════════════

CREATE TABLE IF NOT EXISTS "fee_types" (
  "id"             UUID           NOT NULL DEFAULT gen_random_uuid(),
  "nameAr"         TEXT           NOT NULL,
  "nameEn"         TEXT,
  "legalBasis"     TEXT,
  "frequency"      "FeeFrequency" NOT NULL,
  "defaultBearer"  "FeeBearer"    NOT NULL DEFAULT 'OCCUPANT',
  "defaultBasis"   "FeeBasis",
  "lateFeeApplies" BOOLEAN        NOT NULL DEFAULT true,
  "revenueArticle" TEXT,
  "isSystem"       BOOLEAN        NOT NULL DEFAULT false,
  "isActive"       BOOLEAN        NOT NULL DEFAULT true,
  "sortOrder"      INTEGER        NOT NULL DEFAULT 100,
  "createdById"    UUID,
  "createdAt"      TIMESTAMP(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fee_types_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "fee_notices" ADD COLUMN IF NOT EXISTS "feeTypeId" UUID;

-- ═════════════════════════  keys and checks  ══════════════════════════════

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT * FROM (VALUES
      ('fee_types', 'fee_types_createdById_fkey',
         'FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE'),
      ('fee_notices', 'fee_notices_feeTypeId_fkey',
         'FOREIGN KEY ("feeTypeId") REFERENCES "fee_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('fee_types', 'fee_types_names_trimmed',
         $c$CHECK ("nameAr" = btrim("nameAr") AND "nameAr" <> ''
                AND ("nameEn" IS NULL OR ("nameEn" = btrim("nameEn") AND "nameEn" <> ''))
                AND ("legalBasis" IS NULL OR ("legalBasis" = btrim("legalBasis") AND "legalBasis" <> ''))
                AND ("revenueArticle" IS NULL OR ("revenueArticle" = btrim("revenueArticle") AND "revenueArticle" <> '')))$c$),
      ('fee_types', 'fee_types_system_has_no_author',
         $c$CHECK (NOT "isSystem" OR "createdById" IS NULL)$c$)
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

CREATE UNIQUE INDEX IF NOT EXISTS "fee_types_nameAr_key" ON "fee_types" ("nameAr");
CREATE INDEX IF NOT EXISTS "fee_types_createdById_idx" ON "fee_types" ("createdById");
-- The key's RESTRICT check, the guard's lookup, and "once per fee type per period" (BF-29).
CREATE INDEX IF NOT EXISTS "fee_notices_feeTypeId_idx" ON "fee_notices" ("feeTypeId");

-- ══════════════════════════════  trigger  ═════════════════════════════════

CREATE OR REPLACE FUNCTION guard_fee_type() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  in_use BOOLEAN;
BEGIN
  IF OLD."isSystem" AND NOT NEW."isSystem" THEN
    RAISE EXCEPTION 'fee type %: a system type stays a system type', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  IF NOT OLD."isSystem" AND NEW."isSystem" THEN
    RAISE EXCEPTION 'fee type %: a custom type never becomes a system type', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."frequency" IS DISTINCT FROM OLD."frequency" THEN
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I."fee_notices" WHERE "feeTypeId" = $1)', TG_TABLE_SCHEMA)
      INTO in_use USING OLD."id";
    IF in_use THEN
      RAISE EXCEPTION 'fee type %: notices were issued for it, so its frequency stays', OLD."id"
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
ALTER FUNCTION guard_fee_type() SET search_path = pg_catalog;

DROP TRIGGER IF EXISTS "fee_types_guard" ON "fee_types";
CREATE TRIGGER "fee_types_guard"
  BEFORE UPDATE ON "fee_types"
  FOR EACH ROW EXECUTE FUNCTION guard_fee_type();

-- ═══════════════════════════  system rows  ════════════════════════════════

INSERT INTO "fee_types"
  ("nameAr", "nameEn", "legalBasis", "frequency", "defaultBearer", "lateFeeApplies", "isSystem", "sortOrder")
SELECT v."nameAr", v."nameEn", v."legalBasis", v."frequency"::"FeeFrequency", v."defaultBearer"::"FeeBearer",
       true, true, v."sortOrder"
FROM (VALUES
  ('القيمة التأجيرية', 'Rental value fee',
     'القانون 60/1988، المادتان 3 و4', 'ANNUALLY', 'OCCUPANT', 10),
  ('رسم صيانة الأرصفة والمجارير', 'Sidewalk and sewer maintenance fee',
     'القانون 60/1988، المادة 79', 'ANNUALLY', 'OCCUPANT', 20)
) AS v("nameAr", "nameEn", "legalBasis", "frequency", "defaultBearer", "sortOrder")
WHERE NOT EXISTS (SELECT 1 FROM "fee_types" t WHERE t."nameAr" = v."nameAr");
