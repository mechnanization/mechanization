-- 0137_cancel_free_request_in_review
--
-- == What it is for ==
--
-- D3-709 (DR-01), the owner's decision of 2026-12-12: a citizen may cancel a
-- free request until the office approves or rejects it. A request with no fee
-- starts IN_REVIEW, and `guard_citizen_request()` had no step from there to
-- CANCELLED, so nobody could cancel it and it held its one-open-request place
-- until a clerk decided it.
--
-- The guard is replaced forward with one step added:
--
--      IN_REVIEW → CANCELLED, only when the request has no bill.
--
-- A request with a bill is still refused this step, whatever the bill's state
-- (paid, written off or cancelled). One whose bill the manager cancels goes
-- back to AWAITING_PAYMENT first, as before
-- (`cancelRequestOfCancelledBill`, features/citizen-requests/cancelled-bill.ts).
--
-- The body is the one 0121_request_forms left, NOT 0094's: 0121 replaced 0094's
-- to tie a request to a published version of its form, and starting from 0094
-- would drop those rules. Every other line is unchanged.
--
-- == Safety ==
--
-- Additive: one function replaced, one more step accepted, nothing newly
-- refused. No table, column, constraint, index or row is touched, so
-- `schema.prisma` does not change, and existing rows are not re-judged (the
-- guard fires on writes only). The trigger `citizen_requests_guard` (0094) keeps
-- pointing at the function and is not recreated. No table lock is taken.
--
-- The build serving production when this lands never attempts the new step
-- (`CitizenRequestsService.cancel` accepts AWAITING_PAYMENT only) and keeps
-- working; the code that uses it is D3-710. A rollback is a redeploy.
--
-- `CREATE OR REPLACE` drops a function's settings, so the function is pinned to
-- its schema again below, as 0094 and 0121 do. Unqualified names (the migrator
-- sets `search_path`). Idempotent. Written by hand; applied only through
-- scripts/db/deploy.mjs.

CREATE OR REPLACE FUNCTION guard_citizen_request() RETURNS TRIGGER AS $fn$
DECLARE
  form_link BOOLEAN := false;
  strip TEXT[] := ARRAY['citizenId', 'updatedAt'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'citizen request %: a request is rejected or cancelled, never removed', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW."status" NOT IN ('AWAITING_PAYMENT', 'IN_REVIEW') THEN
      RAISE EXCEPTION 'citizen request %: a request starts AWAITING_PAYMENT or IN_REVIEW, not %', NEW."id", NEW."status"
        USING ERRCODE = 'check_violation';
    END IF;
    IF num_nonnulls(
         NEW."citizenPaymentId", NEW."paidAt", NEW."readyAt", NEW."readyById", NEW."statement",
         NEW."clearanceSnapshot", NEW."completedAt", NEW."completedById", NEW."rejectedAt",
         NEW."rejectedById", NEW."rejectionReason", NEW."cancelledAt", NEW."cancelledById"
       ) > 0 THEN
      RAISE EXCEPTION 'citizen request %: a new request carries no bill and no stamp', NEW."id"
        USING ERRCODE = 'check_violation';
    END IF;
    -- 0121: a request is filed against a published version of its own form.
    IF NEW."formVersionId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "request_form_versions" v
       WHERE v."id" = NEW."formVersionId" AND v."formId" = NEW."formId" AND v."status" = 'PUBLISHED'
    ) THEN
      RAISE EXCEPTION 'citizen request %: form version % is not a published version of form %',
        NEW."id", NEW."formVersionId", NEW."formId"
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."propertyEntryId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "property_entries" e
        JOIN "registrations" r ON r."id" = e."registrationId"
       WHERE e."id" = NEW."propertyEntryId" AND r."citizenId" = NEW."citizenId"
    ) THEN
      RAISE EXCEPTION 'citizen request %: card % is not on the citizen''s file', NEW."id", NEW."propertyEntryId"
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."buildingUnitId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "building_units" u
       WHERE u."id" = NEW."buildingUnitId" AND u."propertyEntryId" = NEW."propertyEntryId"
    ) THEN
      RAISE EXCEPTION 'citizen request %: flat % is not on card %', NEW."id", NEW."buildingUnitId", NEW."propertyEntryId"
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    -- 0121: the form is linked once, from NULL, both columns together, in any status.
    form_link := OLD."formId" IS NULL AND OLD."formVersionId" IS NULL
             AND NEW."formId" IS NOT NULL AND NEW."formVersionId" IS NOT NULL;
    IF form_link THEN
      strip := ARRAY['citizenId', 'updatedAt', 'formId', 'formVersionId'];
      IF NOT EXISTS (
        SELECT 1 FROM "request_form_versions" v
         WHERE v."id" = NEW."formVersionId" AND v."formId" = NEW."formId" AND v."status" = 'PUBLISHED'
      ) THEN
        RAISE EXCEPTION 'citizen request %: form version % is not a published version of form %',
          OLD."id", NEW."formVersionId", NEW."formId"
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    IF OLD."status" IN ('COMPLETED', 'REJECTED', 'CANCELLED') AND (
      to_jsonb(NEW) - strip IS DISTINCT FROM to_jsonb(OLD) - strip
    ) THEN
      RAISE EXCEPTION 'citizen request %: a % request changes no more', OLD."id", OLD."status"
        USING ERRCODE = 'check_violation';
    END IF;

    IF NEW."status" IS DISTINCT FROM OLD."status" AND NOT (
         (OLD."status" = 'AWAITING_PAYMENT' AND NEW."status" IN ('IN_REVIEW', 'REJECTED', 'CANCELLED'))
      OR (OLD."status" = 'IN_REVIEW' AND NEW."status" IN ('READY_FOR_PICKUP', 'REJECTED'))
      OR (OLD."status" = 'IN_REVIEW' AND NEW."status" = 'AWAITING_PAYMENT' AND OLD."citizenPaymentId" IS NOT NULL)
      -- 0137: a free request may be cancelled until the office decides it; one with a bill may not.
      OR (OLD."status" = 'IN_REVIEW' AND NEW."status" = 'CANCELLED' AND OLD."citizenPaymentId" IS NULL)
      OR (OLD."status" = 'READY_FOR_PICKUP' AND NEW."status" = 'COMPLETED')
    ) THEN
      RAISE EXCEPTION 'citizen request %: % cannot become %', OLD."id", OLD."status", NEW."status"
        USING ERRCODE = 'check_violation';
    END IF;

    IF (OLD."citizenPaymentId" IS NOT NULL AND NEW."citizenPaymentId" IS DISTINCT FROM OLD."citizenPaymentId")
       OR (OLD."citizenPaymentId" IS NULL AND NEW."citizenPaymentId" IS NOT NULL AND OLD."status" <> 'AWAITING_PAYMENT') THEN
      RAISE EXCEPTION 'citizen request %: its bill is linked once, while it waits for payment', OLD."id"
        USING ERRCODE = 'check_violation';
    END IF;

    IF NEW."paidAt" IS DISTINCT FROM OLD."paidAt" AND NOT (
      (OLD."status", NEW."status") IN (('AWAITING_PAYMENT', 'IN_REVIEW'), ('IN_REVIEW', 'AWAITING_PAYMENT'))
    ) THEN
      RAISE EXCEPTION 'citizen request %: paidAt moves only with the payment', OLD."id"
        USING ERRCODE = 'check_violation';
    END IF;

    -- Each step's stamps are written by that step, and by nothing else: the paper's content only
    -- on IN_REVIEW → READY_FOR_PICKUP, the hand-over only on READY_FOR_PICKUP → COMPLETED, and so on.
    IF (NEW."readyAt", NEW."readyById", NEW."statement", NEW."clearanceSnapshot")
         IS DISTINCT FROM (OLD."readyAt", OLD."readyById", OLD."statement", OLD."clearanceSnapshot")
       AND NOT (OLD."status" = 'IN_REVIEW' AND NEW."status" = 'READY_FOR_PICKUP') THEN
      RAISE EXCEPTION 'citizen request %: the paper is written once, when it is made ready', OLD."id"
        USING ERRCODE = 'check_violation';
    END IF;
    IF (NEW."completedAt", NEW."completedById") IS DISTINCT FROM (OLD."completedAt", OLD."completedById")
       AND NOT (OLD."status" = 'READY_FOR_PICKUP' AND NEW."status" = 'COMPLETED') THEN
      RAISE EXCEPTION 'citizen request %: the hand-over is stamped when it is handed over', OLD."id"
        USING ERRCODE = 'check_violation';
    END IF;
    IF (NEW."rejectedAt", NEW."rejectedById", NEW."rejectionReason")
         IS DISTINCT FROM (OLD."rejectedAt", OLD."rejectedById", OLD."rejectionReason")
       AND NOT (NEW."status" = 'REJECTED' AND OLD."status" <> 'REJECTED') THEN
      RAISE EXCEPTION 'citizen request %: a rejection is stamped when it is rejected', OLD."id"
        USING ERRCODE = 'check_violation';
    END IF;
    IF (NEW."cancelledAt", NEW."cancelledById") IS DISTINCT FROM (OLD."cancelledAt", OLD."cancelledById")
       AND NOT (NEW."status" = 'CANCELLED' AND OLD."status" <> 'CANCELLED') THEN
      RAISE EXCEPTION 'citizen request %: a cancellation is stamped when it is cancelled', OLD."id"
        USING ERRCODE = 'check_violation';
    END IF;

    -- 0121: the form never changes once set, but for the one-time link above.
    IF NOT form_link AND (
         NEW."formId" IS DISTINCT FROM OLD."formId" OR NEW."formVersionId" IS DISTINCT FROM OLD."formVersionId"
       ) THEN
      RAISE EXCEPTION 'citizen request %: its form is linked once, from none, and never changes', OLD."id"
        USING ERRCODE = 'check_violation';
    END IF;

    IF NEW."id" IS DISTINCT FROM OLD."id"
      OR NEW."requestNumber" IS DISTINCT FROM OLD."requestNumber"
      OR NEW."channel" IS DISTINCT FROM OLD."channel"
      OR NEW."requestType" IS DISTINCT FROM OLD."requestType"
      OR NEW."applicantCapacity" IS DISTINCT FROM OLD."applicantCapacity"
      OR NEW."propertyEntryId" IS DISTINCT FROM OLD."propertyEntryId"
      OR NEW."buildingUnitId" IS DISTINCT FROM OLD."buildingUnitId"
      OR NEW."purpose" IS DISTINCT FROM OLD."purpose"
      OR NEW."clientRequestId" IS DISTINCT FROM OLD."clientRequestId"
      OR NEW."createdById" IS DISTINCT FROM OLD."createdById"
      OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
      RAISE EXCEPTION 'citizen request %: what was asked, for what and by whom does not change', OLD."id"
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- A cancelled request has no bill, or a bill that is itself cancelled (decision of 2026-10-13).
  IF NEW."status" = 'CANCELLED' AND NEW."citizenPaymentId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "citizen_payments" p
     WHERE p."id" = NEW."citizenPaymentId" AND p."paymentStatus" = 'CANCELLED'
  ) THEN
    RAISE EXCEPTION 'citizen request %: cancelled while its bill % still stands', NEW."id", NEW."citizenPaymentId"
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END
$fn$ LANGUAGE plpgsql;

DO $$
BEGIN
  EXECUTE format(
    'ALTER FUNCTION %I.guard_citizen_request() SET search_path = %I, pg_catalog',
    CURRENT_SCHEMA(), CURRENT_SCHEMA()
  );
END
$$;
