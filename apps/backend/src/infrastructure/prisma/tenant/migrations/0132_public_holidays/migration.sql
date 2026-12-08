-- 0132_public_holidays
--
-- «العطل الرسمية» — the public holidays a municipality keeps, so art. 107's
-- deadline moves past them as it moves past a weekend (BF-80, found in BF-42;
-- docs/billing-charges-plan.md §8).
--
-- == What it is for ======================================================
--
-- Art. 107 gives two months to pay; a period that ends on a day the office is
-- closed runs to the next working day. BF-42 moves the deadline past Saturday
-- and Sunday only (the product owner's decision of 2026-12-06). A deadline on
-- Independence Day, an Eid or Christmas was read as a working day, so art.
-- 109's first month began a day early for every bill due on that date.
--
--   public_holidays     one closed day: the date, its name in Arabic and
--                       English, who entered it and when. A year's list can be
--                       entered ahead; an Eid's day is entered when announced.
--
-- The nightly job (`LatePenaltyService`) reads the whole list once per run. A
-- day added after a month was counted lowers the penalty by the history rule
-- the job already uses for a receipt dated earlier; a day removed raises it
-- again on a bill still owed (a settled bill or a cancelled penalty is never
-- reopened). Neither moves money.
--
-- == The rules, in the database ==========================================
--
--   public_holidays_day_key         a day is listed once.
--   public_holidays_names_trimmed   names trimmed and not empty; the English
--                                   one may be NULL.
--   public_holidays_createdById_fkey
--                                   SET NULL, as on `fee_types`: the list
--                                   outlives the person who typed it. Who
--                                   added or removed a day is in the audit
--                                   trail (Tier 1).
--
-- A row is edited and deleted freely: a wrong date is corrected, and the audit
-- trail keeps every version.
--
-- == Safety ==============================================================
--
-- Additive: one new table, nothing seeded (the dates come from the
-- municipality; this system does not invent them). No existing table is
-- altered or locked beyond the key's SHARE ROW EXCLUSIVE on `users` for the
-- foreign key, held to this file's commit. The build serving production when
-- this lands never reads the table. No citizen row is read or written.

CREATE TABLE IF NOT EXISTS "public_holidays" (
  "id"          UUID         NOT NULL DEFAULT gen_random_uuid(),
  "day"         DATE         NOT NULL,
  "nameAr"      TEXT         NOT NULL,
  "nameEn"      TEXT,
  "createdById" UUID,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "public_holidays_pkey" PRIMARY KEY ("id")
);

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT * FROM (VALUES
      ('public_holidays', 'public_holidays_createdById_fkey',
         'FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE'),
      ('public_holidays', 'public_holidays_names_trimmed',
         $c$CHECK ("nameAr" = btrim("nameAr") AND "nameAr" <> ''
                AND ("nameEn" IS NULL OR ("nameEn" = btrim("nameEn") AND "nameEn" <> '')))$c$)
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

CREATE UNIQUE INDEX IF NOT EXISTS "public_holidays_day_key" ON "public_holidays" ("day");
CREATE INDEX IF NOT EXISTS "public_holidays_createdById_idx" ON "public_holidays" ("createdById");
