-- 0125_staff_day3ati_role_backfill
--
-- == What it is for ======================================================
--
-- Writes down, in `users.day3atiRole` and `users.day3atiPermissions` (0124),
-- the Day3ati role each staff account holds today under the rules the code
-- worked out until 2026-12-02 (`planStaffSync`), so that nobody's News or
-- Complaints changes on the day the stored role takes over:
--
--   1. `handlesComplaints` on (0123) and any role but VIEWER
--      (`COMPLAINTS_OFFICER_ROLES`)            -> `complaints_officer`;
--   2. otherwise SUPER_ADMIN or ADMINISTRATIVE_OFFICER
--      (`NEWS_EDITOR_ROLES`)                    -> `news_editor`;
--   3. anyone else                              -> no role, as before.
--
-- Deactivated and deleted accounts are given their role too: under the old
-- rules a re-activated or restored account got it back, and the stored role
-- keeps that. Nothing is sent to Day3ati for an account that is not active.
--
-- The permissions are those Day3ati's integration guide lists for the two
-- roles (received 2026-12-02). The first sync of an account (any save, or
-- «مزامنة») replaces them with what Day3ati lists then.
--
-- == Safety ==============================================================
--
-- Touches staff rows only (`"kind" = 'STAFF'`); no citizen row is read for
-- its data or written. A few rows per municipality. Runs only while no staff
-- account holds a stored role yet, so a replay after an administrator has
-- chosen or cleared roles changes nothing. The build serving production when
-- this lands never reads these columns, so it changes nothing there until the
-- code that reads them is deployed.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "users" WHERE "kind" = 'STAFF' AND "day3atiRole" IS NOT NULL) THEN
    RETURN;
  END IF;

  UPDATE "users"
     SET "day3atiRole" = 'complaints_officer',
         "day3atiPermissions" = ARRAY['complaints.manage', 'complaints.view', 'dashboard.access']::TEXT[]
   WHERE "kind" = 'STAFF'
     AND "handlesComplaints"
     AND "role" IS NOT NULL
     AND "role" <> 'VIEWER';

  UPDATE "users"
     SET "day3atiRole" = 'news_editor',
         "day3atiPermissions" = ARRAY['dashboard.access', 'news.publish', 'news.write']::TEXT[]
   WHERE "kind" = 'STAFF'
     AND "day3atiRole" IS NULL
     AND "role" IN ('SUPER_ADMIN', 'ADMINISTRATIVE_OFFICER');
END
$$;
