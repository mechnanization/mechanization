-- 0117_census_retry_keys
--
-- A retry key for the three census records an officer creates with one press.
--
-- == What it is for ======================================================
--
--   cases.clientRequestId               «حالة متابعة» opened from the doorstep
--   unit_visits.clientRequestId         a visit logged on a flat
--   damage_assessments.clientRequestId  a damage reading on a flat or a building
--
-- One id per press. A retry after a lost answer finds the row the first press
-- created instead of creating a second one (audit SUBMIT-07, D3-297). None of
-- the three create routes took a key: a phone on a stairwell's signal that
-- lost the answer and pressed again opened a second case, logged a second
-- visit (which counts towards D10's escalation; the 12-hour repeat question
-- is answered «نعم» by an officer who thinks the first press failed), or
-- appended a second damage reading. A visit is not paid twice — the pay is
-- distinct units on credited registrations — but it is counted twice.
--
-- `unit_occupancies` takes no key, by the user's decision of 2026-11-29:
-- recording an occupancy is an upsert on the open spell of (unit, citizen),
-- so a retry already lands on the row the first press wrote, and a key
-- overwritten by each correction would let a late retry undo a newer one.
--
-- == Safety ==============================================================
--
-- Additive only: three nullable columns, NULL on every existing row, and one
-- unique index over each. NULLs are distinct, so every existing row passes,
-- and so does every row written without a key (the system's own cases, the
-- seed, a client that sends none). A plain unique index and not a partial one,
-- as on every other `clientRequestId` since 0066: Prisma's `@unique` declares
-- exactly this, so `tenant-schema-drift.integration.spec.ts` reads no drift.
-- The build serving production when this lands never reads or writes the
-- columns; a rollback is a redeploy. Idempotent: every statement can run twice.
-- Ships alone, before the code that uses it (CLAUDE.md non-negotiable 5).
--
-- The indexes are built without CONCURRENTLY because the migrator wraps each
-- migration in a transaction (docs/database.md). The three tables hold one row
-- per case, visit and reading — a few thousand per municipality today — and
-- each build is one scan of a column that is NULL throughout, so the write lock
-- it takes lasts that scan.

ALTER TABLE "cases" ADD COLUMN IF NOT EXISTS "clientRequestId" UUID;
ALTER TABLE "unit_visits" ADD COLUMN IF NOT EXISTS "clientRequestId" UUID;
ALTER TABLE "damage_assessments" ADD COLUMN IF NOT EXISTS "clientRequestId" UUID;

CREATE UNIQUE INDEX IF NOT EXISTS "cases_clientRequestId_key"
    ON "cases" ("clientRequestId");
CREATE UNIQUE INDEX IF NOT EXISTS "unit_visits_clientRequestId_key"
    ON "unit_visits" ("clientRequestId");
CREATE UNIQUE INDEX IF NOT EXISTS "damage_assessments_clientRequestId_key"
    ON "damage_assessments" ("clientRequestId");
