-- 0002_platform_admin: the registry for the System Admin console.
--
-- The platform operator's identity and sessions, a municipality's feature switches,
-- its subscription (a versioned plan and an append-only payment ledger), the
-- console's own audit log, and seven columns on `tenants` (tier, the deactivation
-- record, the provisioning job's state). Design: docs/platform-admin-plan.md §3;
-- decisions: docs/open-decisions.md §33 (decided 2026-12-04).
--
-- The registry holds no citizen data, before or after this file.
--
-- Additive only. New types, tables and columns; every new `tenants` column is
-- nullable or has a constant default, which Postgres adds without rewriting the
-- table. The previous release reads the columns it knows and writes none of the
-- new ones, and no CHECK here can refuse what it writes: the one that could
-- (`provisioningStatus` READY exactly when `provisionedAt` is set) is left for a
-- later migration, once `provisionTenant` writes the status.
--
-- Scanner warnings, and why they are safe: one `UPDATE … SET` (the backfill of
-- `provisioningStatus`, over the few rows of `tenants`) and `CREATE INDEX` without
-- CONCURRENTLY (on tables this file creates empty, so the lock is on nothing).
--
-- Idempotent, as docs/database.md asks of every migration: types, constraints and
-- triggers are created inside guards on `CURRENT_SCHEMA()`, tables, columns and
-- indexes with IF NOT EXISTS, and the backfill does nothing the second time.

-- ── Types ───────────────────────────────────────────────────────────────────────

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('TenantProvisioningStatus', $d$CREATE TYPE "TenantProvisioningStatus" AS ENUM ('PENDING', 'PROVISIONING', 'READY', 'FAILED')$d$),
    ('SubscriptionPaymentModel', $d$CREATE TYPE "SubscriptionPaymentModel" AS ENUM ('SETUP_AND_RECURRING', 'RECURRING_ONLY', 'SETUP_ONLY')$d$),
    ('SubscriptionCycle',        $d$CREATE TYPE "SubscriptionCycle" AS ENUM ('MONTHLY', 'QUARTERLY', 'ANNUAL')$d$),
    ('SubscriptionEntryKind',    $d$CREATE TYPE "SubscriptionEntryKind" AS ENUM ('PAYMENT', 'REVERSAL')$d$)
  ) AS v(name, ddl)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_type ty JOIN pg_namespace n ON n.oid = ty.typnamespace
       WHERE ty.typname = t.name AND n.nspname = CURRENT_SCHEMA()
    ) THEN
      EXECUTE t.ddl;
    END IF;
  END LOOP;
END
$$;

-- ── tenants: seven new columns ──────────────────────────────────────────────────

ALTER TABLE "tenants"
  ADD COLUMN IF NOT EXISTS "tier" TEXT,
  ADD COLUMN IF NOT EXISTS "deactivatedAt" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "deactivatedById" UUID,
  ADD COLUMN IF NOT EXISTS "deactivationReason" TEXT,
  ADD COLUMN IF NOT EXISTS "provisioningStatus" "TenantProvisioningStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS "provisioningError" TEXT,
  ADD COLUMN IF NOT EXISTS "provisioningAttemptedAt" TIMESTAMPTZ(3);

-- ── Tables ──────────────────────────────────────────────────────────────────────

-- The operator. TOTP is enrolled by the CLI that creates the row, so there is no
-- pending secret; no session is issued while `totpSecret` is NULL.
CREATE TABLE IF NOT EXISTS "platform_operators" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "emailNormalized" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "totpSecret" TEXT,
    "totpConfirmedAt" TIMESTAMPTZ(3),
    "lastTotpStep" BIGINT,
    "totpFailedAttempts" INTEGER NOT NULL DEFAULT 0,
    "totpLockedUntil" TIMESTAMPTZ(3),
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "lastLoginAt" TIMESTAMPTZ(3),
    "disabledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "platform_operators_pkey" PRIMARY KEY ("id")
);

-- The operator's sessions, rotated like `staff_refresh_tokens`.
CREATE TABLE IF NOT EXISTS "platform_refresh_tokens" (
    "id" UUID NOT NULL,
    "operatorId" UUID NOT NULL,
    "familyId" UUID NOT NULL,
    "parentId" UUID,
    "tokenHash" TEXT NOT NULL,
    "tokenVersion" INTEGER NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMPTZ(3),
    "supersededAt" TIMESTAMPTZ(3),
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "platform_refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- One switch per municipality and feature; a missing row means off.
CREATE TABLE IF NOT EXISTS "tenant_features" (
    "tenantId" UUID NOT NULL,
    "featureKey" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "changedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changedById" UUID,

    CONSTRAINT "tenant_features_pkey" PRIMARY KEY ("tenantId","featureKey")
);

-- A municipality's price, versioned by `effectiveFrom`, written once. No UNIQUE on
-- (tenantId, effectiveFrom): a mistyped version is corrected by entering it again,
-- and among equal dates the one created last is in force.
CREATE TABLE IF NOT EXISTS "tenant_subscription_plans" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "paymentModel" "SubscriptionPaymentModel" NOT NULL,
    "cycle" "SubscriptionCycle",
    "currency" TEXT NOT NULL,
    "setupFee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "recurringAmount" DECIMAL(14,2),
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" UUID NOT NULL,

    CONSTRAINT "tenant_subscription_plans_pkey" PRIMARY KEY ("id")
);

-- The recharge ledger, append-only; a mistake is corrected by a REVERSAL.
CREATE TABLE IF NOT EXISTS "tenant_subscription_payments" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "kind" "SubscriptionEntryKind" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "receivedOn" DATE NOT NULL,
    "method" TEXT,
    "reference" TEXT,
    "note" TEXT,
    "reversesId" UUID,
    "clientRequestId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" UUID NOT NULL,

    CONSTRAINT "tenant_subscription_payments_pkey" PRIMARY KEY ("id")
);

-- What the console did, append-only, kept without expiry.
CREATE TABLE IF NOT EXISTS "platform_audit_log" (
    "id" UUID NOT NULL,
    "operatorId" UUID,
    "action" TEXT NOT NULL,
    "tenantId" UUID,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_audit_log_pkey" PRIMARY KEY ("id")
);

-- ── Indexes ─────────────────────────────────────────────────────────────────────

CREATE UNIQUE INDEX IF NOT EXISTS "platform_operators_emailNormalized_key" ON "platform_operators"("emailNormalized");
CREATE UNIQUE INDEX IF NOT EXISTS "platform_refresh_tokens_tokenHash_key" ON "platform_refresh_tokens"("tokenHash");
CREATE INDEX IF NOT EXISTS "platform_refresh_tokens_operatorId_idx" ON "platform_refresh_tokens"("operatorId");
CREATE INDEX IF NOT EXISTS "platform_refresh_tokens_familyId_idx" ON "platform_refresh_tokens"("familyId");
CREATE INDEX IF NOT EXISTS "platform_refresh_tokens_parentId_idx" ON "platform_refresh_tokens"("parentId");
CREATE INDEX IF NOT EXISTS "platform_refresh_tokens_expiresAt_idx" ON "platform_refresh_tokens"("expiresAt");
CREATE INDEX IF NOT EXISTS "tenant_subscription_plans_tenantId_effectiveFrom_createdAt_idx" ON "tenant_subscription_plans"("tenantId", "effectiveFrom", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "tenant_subscription_payments_reversesId_key" ON "tenant_subscription_payments"("reversesId");
CREATE INDEX IF NOT EXISTS "tenant_subscription_payments_tenantId_receivedOn_idx" ON "tenant_subscription_payments"("tenantId", "receivedOn");
CREATE UNIQUE INDEX IF NOT EXISTS "tenant_subscription_payments_tenantId_clientRequestId_key" ON "tenant_subscription_payments"("tenantId", "clientRequestId");
CREATE INDEX IF NOT EXISTS "platform_audit_log_createdAt_idx" ON "platform_audit_log"("createdAt");
CREATE INDEX IF NOT EXISTS "platform_audit_log_tenantId_createdAt_idx" ON "platform_audit_log"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "platform_audit_log_operatorId_idx" ON "platform_audit_log"("operatorId");

-- ── Constraints: foreign keys (all RESTRICT: nothing here is ever deleted) and CHECKs ──
--
-- Named `<table>_<rule>`, so `violatedCheckConstraint` can turn a broken rule into a
-- coded refusal. Every comparison that could meet a NULL says so: a CHECK passes on
-- NULL (docs/gotchas.md).

DO $$
DECLARE
  c record;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    -- Foreign keys.
    ('tenants_deactivatedById_fkey',
     $d$ALTER TABLE "tenants" ADD CONSTRAINT "tenants_deactivatedById_fkey" FOREIGN KEY ("deactivatedById") REFERENCES "platform_operators"("id") ON DELETE RESTRICT ON UPDATE CASCADE$d$),
    ('platform_refresh_tokens_operatorId_fkey',
     $d$ALTER TABLE "platform_refresh_tokens" ADD CONSTRAINT "platform_refresh_tokens_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "platform_operators"("id") ON DELETE RESTRICT ON UPDATE CASCADE$d$),
    ('tenant_features_tenantId_fkey',
     $d$ALTER TABLE "tenant_features" ADD CONSTRAINT "tenant_features_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE$d$),
    ('tenant_features_changedById_fkey',
     $d$ALTER TABLE "tenant_features" ADD CONSTRAINT "tenant_features_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "platform_operators"("id") ON DELETE RESTRICT ON UPDATE CASCADE$d$),
    ('tenant_subscription_plans_tenantId_fkey',
     $d$ALTER TABLE "tenant_subscription_plans" ADD CONSTRAINT "tenant_subscription_plans_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE$d$),
    ('tenant_subscription_plans_createdById_fkey',
     $d$ALTER TABLE "tenant_subscription_plans" ADD CONSTRAINT "tenant_subscription_plans_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "platform_operators"("id") ON DELETE RESTRICT ON UPDATE CASCADE$d$),
    ('tenant_subscription_payments_tenantId_fkey',
     $d$ALTER TABLE "tenant_subscription_payments" ADD CONSTRAINT "tenant_subscription_payments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE$d$),
    ('tenant_subscription_payments_reversesId_fkey',
     $d$ALTER TABLE "tenant_subscription_payments" ADD CONSTRAINT "tenant_subscription_payments_reversesId_fkey" FOREIGN KEY ("reversesId") REFERENCES "tenant_subscription_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE$d$),
    ('tenant_subscription_payments_createdById_fkey',
     $d$ALTER TABLE "tenant_subscription_payments" ADD CONSTRAINT "tenant_subscription_payments_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "platform_operators"("id") ON DELETE RESTRICT ON UPDATE CASCADE$d$),
    ('platform_audit_log_operatorId_fkey',
     $d$ALTER TABLE "platform_audit_log" ADD CONSTRAINT "platform_audit_log_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "platform_operators"("id") ON DELETE RESTRICT ON UPDATE CASCADE$d$),
    ('platform_audit_log_tenantId_fkey',
     $d$ALTER TABLE "platform_audit_log" ADD CONSTRAINT "platform_audit_log_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE$d$),

    -- tenants. A deactivation is recorded whole, and only on an inactive row. The
    -- other way is allowed: rows deactivated before this file have no record.
    ('tenants_tier_format',
     $d$ALTER TABLE "tenants" ADD CONSTRAINT "tenants_tier_format" CHECK ("tier" IS NULL OR "tier" ~ '^[a-z][a-z0-9_]{0,31}$')$d$),
    ('tenants_deactivation_recorded_whole',
     $d$ALTER TABLE "tenants" ADD CONSTRAINT "tenants_deactivation_recorded_whole" CHECK (("deactivatedAt" IS NULL) = ("deactivationReason" IS NULL) AND ("deactivatedById" IS NULL OR "deactivatedAt" IS NOT NULL))$d$),
    ('tenants_deactivation_means_inactive',
     $d$ALTER TABLE "tenants" ADD CONSTRAINT "tenants_deactivation_means_inactive" CHECK ("deactivatedAt" IS NULL OR NOT "isActive")$d$),
    ('tenants_deactivation_reason_present',
     $d$ALTER TABLE "tenants" ADD CONSTRAINT "tenants_deactivation_reason_present" CHECK ("deactivationReason" IS NULL OR btrim("deactivationReason") <> '')$d$),
    ('tenants_provisioning_error_length',
     $d$ALTER TABLE "tenants" ADD CONSTRAINT "tenants_provisioning_error_length" CHECK ("provisioningError" IS NULL OR length("provisioningError") <= 2000)$d$),

    -- platform_operators.
    ('platform_operators_email_normalized',
     $d$ALTER TABLE "platform_operators" ADD CONSTRAINT "platform_operators_email_normalized" CHECK ("emailNormalized" = lower(btrim("email")))$d$),
    ('platform_operators_display_name_present',
     $d$ALTER TABLE "platform_operators" ADD CONSTRAINT "platform_operators_display_name_present" CHECK (btrim("displayName") <> '')$d$),
    ('platform_operators_totp_confirmed_whole',
     $d$ALTER TABLE "platform_operators" ADD CONSTRAINT "platform_operators_totp_confirmed_whole" CHECK (("totpSecret" IS NULL) = ("totpConfirmedAt" IS NULL))$d$),
    ('platform_operators_totp_failures_not_negative',
     $d$ALTER TABLE "platform_operators" ADD CONSTRAINT "platform_operators_totp_failures_not_negative" CHECK ("totpFailedAttempts" >= 0)$d$),
    ('platform_operators_token_version_not_negative',
     $d$ALTER TABLE "platform_operators" ADD CONSTRAINT "platform_operators_token_version_not_negative" CHECK ("tokenVersion" >= 0)$d$),

    -- platform_refresh_tokens.
    ('platform_refresh_tokens_hash_format',
     $d$ALTER TABLE "platform_refresh_tokens" ADD CONSTRAINT "platform_refresh_tokens_hash_format" CHECK ("tokenHash" ~ '^[0-9a-f]{64}$')$d$),
    ('platform_refresh_tokens_retry_count_not_negative',
     $d$ALTER TABLE "platform_refresh_tokens" ADD CONSTRAINT "platform_refresh_tokens_retry_count_not_negative" CHECK ("retryCount" >= 0)$d$),

    -- tenant_features. The keys themselves are the catalogue in shared-schemas.
    ('tenant_features_key_format',
     $d$ALTER TABLE "tenant_features" ADD CONSTRAINT "tenant_features_key_format" CHECK ("featureKey" ~ '^[a-z][a-z0-9_]{0,47}$')$d$),

    -- tenant_subscription_plans. The currencies offered (USD, LBP) are a list in
    -- shared-schemas; the database holds the ISO 4217 shape only.
    ('tenant_subscription_plans_currency_format',
     $d$ALTER TABLE "tenant_subscription_plans" ADD CONSTRAINT "tenant_subscription_plans_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$')$d$),
    ('tenant_subscription_plans_setup_fee_not_negative',
     $d$ALTER TABLE "tenant_subscription_plans" ADD CONSTRAINT "tenant_subscription_plans_setup_fee_not_negative" CHECK ("setupFee" >= 0)$d$),
    ('tenant_subscription_plans_recurring_shape',
     $d$ALTER TABLE "tenant_subscription_plans" ADD CONSTRAINT "tenant_subscription_plans_recurring_shape" CHECK (("paymentModel" = 'SETUP_ONLY' AND "cycle" IS NULL AND "recurringAmount" IS NULL) OR ("paymentModel" <> 'SETUP_ONLY' AND "cycle" IS NOT NULL AND "recurringAmount" IS NOT NULL AND "recurringAmount" > 0))$d$),
    ('tenant_subscription_plans_setup_shape',
     $d$ALTER TABLE "tenant_subscription_plans" ADD CONSTRAINT "tenant_subscription_plans_setup_shape" CHECK (("paymentModel" = 'RECURRING_ONLY') = ("setupFee" = 0))$d$),
    ('tenant_subscription_plans_note_length',
     $d$ALTER TABLE "tenant_subscription_plans" ADD CONSTRAINT "tenant_subscription_plans_note_length" CHECK ("note" IS NULL OR length("note") <= 500)$d$),

    -- tenant_subscription_payments. A REVERSAL names its payment and gives a reason;
    -- a PAYMENT names its method. The amount is always positive; `kind` gives the sign.
    ('tenant_subscription_payments_amount_positive',
     $d$ALTER TABLE "tenant_subscription_payments" ADD CONSTRAINT "tenant_subscription_payments_amount_positive" CHECK ("amount" > 0)$d$),
    ('tenant_subscription_payments_currency_format',
     $d$ALTER TABLE "tenant_subscription_payments" ADD CONSTRAINT "tenant_subscription_payments_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$')$d$),
    ('tenant_subscription_payments_method_format',
     $d$ALTER TABLE "tenant_subscription_payments" ADD CONSTRAINT "tenant_subscription_payments_method_format" CHECK ("method" IS NULL OR "method" ~ '^[A-Z][A-Z_]{1,31}$')$d$),
    ('tenant_subscription_payments_reference_length',
     $d$ALTER TABLE "tenant_subscription_payments" ADD CONSTRAINT "tenant_subscription_payments_reference_length" CHECK ("reference" IS NULL OR length("reference") <= 120)$d$),
    ('tenant_subscription_payments_note_length',
     $d$ALTER TABLE "tenant_subscription_payments" ADD CONSTRAINT "tenant_subscription_payments_note_length" CHECK ("note" IS NULL OR length("note") <= 500)$d$),
    ('tenant_subscription_payments_reversal_names_its_payment',
     $d$ALTER TABLE "tenant_subscription_payments" ADD CONSTRAINT "tenant_subscription_payments_reversal_names_its_payment" CHECK (("kind" = 'REVERSAL') = ("reversesId" IS NOT NULL))$d$),
    ('tenant_subscription_payments_payment_has_method',
     $d$ALTER TABLE "tenant_subscription_payments" ADD CONSTRAINT "tenant_subscription_payments_payment_has_method" CHECK ("kind" = 'REVERSAL' OR "method" IS NOT NULL)$d$),
    ('tenant_subscription_payments_reversal_has_reason',
     $d$ALTER TABLE "tenant_subscription_payments" ADD CONSTRAINT "tenant_subscription_payments_reversal_has_reason" CHECK ("kind" <> 'REVERSAL' OR btrim(coalesce("note", '')) <> '')$d$),

    -- platform_audit_log.
    ('platform_audit_log_action_format',
     $d$ALTER TABLE "platform_audit_log" ADD CONSTRAINT "platform_audit_log_action_format" CHECK ("action" ~ '^[a-z][a-z0-9_.]{2,63}$')$d$)
  ) AS v(name, ddl)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint k JOIN pg_namespace n ON n.oid = k.connamespace
       WHERE k.conname = c.name AND n.nspname = CURRENT_SCHEMA()
    ) THEN
      EXECUTE c.ddl;
    END IF;
  END LOOP;
END
$$;

-- ── Triggers ────────────────────────────────────────────────────────────────────
--
-- The plans are written once, and the ledger and the audit log are append-only:
-- row triggers refuse UPDATE and DELETE, and a statement trigger refuses TRUNCATE,
-- which row triggers do not see (0103's reason). The bodies read no table and pin
-- their search_path, so no caller's path can change what they do.

CREATE OR REPLACE FUNCTION reject_registry_mutation() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION '% is append-only (attempted %)', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql SET search_path = pg_catalog;

CREATE OR REPLACE FUNCTION reject_registry_truncate() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is refused', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql SET search_path = pg_catalog;

-- A REVERSAL must name a PAYMENT of the same municipality, with the same amount and
-- currency. A CHECK cannot see another row. The registry is `public`, named here so
-- the body does not depend on the caller's search_path. The message is fixed text,
-- so the application can recognise it.
CREATE OR REPLACE FUNCTION guard_subscription_reversal() RETURNS TRIGGER AS $$
DECLARE
  original public.tenant_subscription_payments%ROWTYPE;
BEGIN
  IF NEW."kind" <> 'REVERSAL' THEN
    RETURN NEW;
  END IF;
  SELECT * INTO original FROM public.tenant_subscription_payments WHERE "id" = NEW."reversesId";
  IF NOT FOUND
     OR original."kind" <> 'PAYMENT'
     OR original."tenantId" <> NEW."tenantId"
     OR original."amount" <> NEW."amount"
     OR original."currency" <> NEW."currency" THEN
    RAISE EXCEPTION 'subscription reversal does not match its payment' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = pg_catalog;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['tenant_subscription_plans', 'tenant_subscription_payments', 'platform_audit_log']
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger tg
        JOIN pg_class c ON c.oid = tg.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE tg.tgname = tbl || '_no_update' AND c.relname = tbl AND n.nspname = CURRENT_SCHEMA()
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION reject_registry_mutation()',
        tbl || '_no_update', tbl
      );
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger tg
        JOIN pg_class c ON c.oid = tg.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE tg.tgname = tbl || '_no_delete' AND c.relname = tbl AND n.nspname = CURRENT_SCHEMA()
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION reject_registry_mutation()',
        tbl || '_no_delete', tbl
      );
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger tg
        JOIN pg_class c ON c.oid = tg.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE tg.tgname = tbl || '_no_truncate' AND c.relname = tbl AND n.nspname = CURRENT_SCHEMA()
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION reject_registry_truncate()',
        tbl || '_no_truncate', tbl
      );
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger tg
      JOIN pg_class c ON c.oid = tg.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE tg.tgname = 'tenant_subscription_payments_reversal_guard'
       AND c.relname = 'tenant_subscription_payments' AND n.nspname = CURRENT_SCHEMA()
  ) THEN
    CREATE TRIGGER tenant_subscription_payments_reversal_guard
      BEFORE INSERT ON "tenant_subscription_payments"
      FOR EACH ROW EXECUTE FUNCTION guard_subscription_reversal();
  END IF;
END
$$;

-- ── Backfill ────────────────────────────────────────────────────────────────────

-- A municipality already provisioned is READY; one never provisioned stays PENDING.
UPDATE "tenants"
   SET "provisioningStatus" = 'READY'
 WHERE "provisionedAt" IS NOT NULL AND "provisioningStatus" = 'PENDING';

-- Every existing municipality, active or not, provisioned or not, gets every feature
-- of the catalogue switched on, so nothing anybody uses disappears when the switches
-- start to be read. The keys: docs/platform-admin-plan.md §10.1 (decided 2026-12-04).
INSERT INTO "tenant_features" ("tenantId", "featureKey", "enabled", "changedAt")
SELECT t."id", k."key", true, CURRENT_TIMESTAMP
  FROM "tenants" t
 CROSS JOIN (VALUES
   ('buildings'), ('cadastre'), ('cases'), ('fees'), ('arrears'),
   ('treasury'), ('requests'), ('quality'), ('reporting'), ('news_complaints')
 ) AS k("key")
ON CONFLICT ("tenantId", "featureKey") DO NOTHING;
