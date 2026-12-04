-- 0128_card_unit_type
--
-- A unit type on a citizen's property card and on its unit lines (BF-22;
-- decision D2 of 2026-12-01; docs/billing-charges-plan.md §10,
-- docs/building-census-plan.md §17.4).
--
-- == What it is for ======================================================
--
-- `property_entries` (a card) and `building_units` (a card's unit lines) keep
-- a base `unitType` and no type id, so a unit known only from a citizen's card
-- can never be a مسجد or a مدرسة, and a notice aimed at a real type (BF-24)
-- cannot reach it. The card picks from the same «أنواع الوحدات» list as the
-- census (D2), so each gains the key `units` gained in 0109:
--
--   property_entries."unitTypeId"   the type the card's unit was filed as.
--   building_units."unitTypeId"     the type of one unit line.
--
-- Both nullable, both RESTRICT to `unit_types` (a type a card uses is switched
-- off, never deleted), both indexed for the key's check and the targeting
-- query. The server writes them with `unitType` from the type's `baseType`
-- (BF-23), as it does for `units`; no CHECK can compare the two across tables.
--
-- == No backfill =========================================================
--
-- NULL is read as the system type of the row's own `unitType` (the ticket's
-- rule, the one `units` followed before 0109's backfill), so every card keeps
-- the meaning it has today and no citizen row is rewritten. A later release
-- may fill the column once the form writes it.
--
-- == Safety ==============================================================
--
-- Additive. Locks, held to this file's commit (docs/database.md, "How tenant
-- migrations run"): ACCESS EXCLUSIVE on `property_entries` and on
-- `building_units` for the ADD COLUMN (catalogue only, no rewrite), the
-- foreign key (validated against a column that is NULL on every row) and the
-- index. Each holds some thousands of rows per municipality (1,693 files with
-- a filing on production, 2026-12-03), so the file runs in about a second. No
-- citizen row is read or written.
--
-- The build serving production when this lands never reads either column and
-- keeps working. A rollback is a redeploy.
--
-- Catalog guards filter on CURRENT_SCHEMA() (see 0050). Idempotent. Written
-- unqualified: the migrator sets `search_path` to the tenant schema.

ALTER TABLE "property_entries" ADD COLUMN IF NOT EXISTS "unitTypeId" UUID;
ALTER TABLE "building_units" ADD COLUMN IF NOT EXISTS "unitTypeId" UUID;

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT * FROM (VALUES
      ('property_entries', 'property_entries_unitTypeId_fkey',
         'FOREIGN KEY ("unitTypeId") REFERENCES "unit_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE'),
      ('building_units', 'building_units_unitTypeId_fkey',
         'FOREIGN KEY ("unitTypeId") REFERENCES "unit_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE')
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

CREATE INDEX IF NOT EXISTS "property_entries_unitTypeId_idx" ON "property_entries" ("unitTypeId");
CREATE INDEX IF NOT EXISTS "building_units_unitTypeId_idx" ON "building_units" ("unitTypeId");
