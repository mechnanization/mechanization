# The billing sprint: the release plan, the pre-flight counts, the test pass on develop

Last verified against the code: `chore/migration-0138` (the next free number only), 2026-12-13; `chore/migration-0137` (the next free number only), 2026-12-13; working tree on `develop@d89f02a2`, 2026-12-10 (B2 includes migration 0136 before the billing code that reads the first assessment date); `docs/billing-release-no-staging` (on `develop@360f41a5`, #394 and #395 merged): §5 is the test pass on `develop` and the local database, not a staging pass (there is no staging environment, the user, 2026-12-10), and B3's "before it" column says so; §1 and §2 still describe the sprint as it stood on 2026-12-08, 2026-12-10; `feat/penalty-choice` (on `develop@f61903fe`): §6's credit × penalty finding closed by BF-89, with migration 0134, 2026-12-09; `chore/merge-train-2026-12-08`: §2's train and the meetings resolved on it, §5 not walked before `develop`, §6's B1 decided and the credit × penalty finding, 2026-12-08; `docs/billing-release-plan` (on `fix/billing-penalty-missed-nights`, #387), the production counts of §4 taken 2026-12-08, with every
open pull request's head and base read from GitHub and every billing migration read on `chore/migration-0133` (#388),
2026-12-08 (BF-72, BF-71). **Nothing below has been run: no pull request of the sprint is merged, every box is
unchecked, and the file says so until a person ticks one with evidence.** Code wins: where this file and the code
disagree, the code is the fact and this file is the bug.

What is released is the design of [billing-charges-plan.md](billing-charges-plan.md) (Jira sprint 346, tickets
labelled `billing-sprint`), under the decisions of [open-decisions.md §32](open-decisions.md). The rules as the engine
applies them, in Arabic, are [municipal-tax-assessment-rules.md](municipal-tax-assessment-rules.md); the clerk's
one page is [billing-clerk-guide.md](billing-clerk-guide.md). The pipeline itself (CI, the backup, staging before
production, the candidate and cutover) is [database-environments.md](database-environments.md).

## 1. Where things stand

- **`main`** ends at tenant migration **0123** and registry `0001`.
- **`develop`** ends at tenant **0125** (`0124_staff_day3ati_role`, `0125_staff_day3ati_role_backfill`) and registry
  `0002_platform_admin`, neither on `main`, and neither part of this sprint. The System Admin console has its own
  four releases ([platform-admin-runbook.md](platform-admin-runbook.md#the-release)).
- **The sprint** is 61 open pull requests stacked on one another, none merged. Its tenant migrations are
  **0126–0133**, all on one chain, each number used once across every open branch (checked 2026-12-08). **0134** is
  taken by the per-billing late penalty (BF-88, 2026-12-09), which ships after 0133 in its own migration pull request;
  migration **0136** records the first completed billing assessment and ships after vacancy migration 0135 (#419) and ahead of its reader. **0137** is taken by the municipal requests (D3-709); **0138** is taken by «مغترب» (D3-713); the next free number is **0139**.
- **Two are drafts:** #366 (Abed, BF-14's rest), which the credits chain stands on, and #375 (Abed, BF-77).

## 2. The pull requests, and the order they merge into `develop`

**2026-12-08: built as one merge train.** The user chose to merge everything into `develop` with the console, and
there is no staging API to walk first. `chore/merge-train-2026-12-08` is taken from `develop@df816dc6`. It merges
the leaves, and each leaf brings its whole stack: #301, #388 (0126–0133), #390 (#304…#387), #380, #381, #371,
#389, #349, #375, and #378's two later doc commits. Every conflict is resolved once, on the train, and git rerere
recorded the resolutions. All 62 open pull requests' heads are in it. The meetings below are resolved on the train
as each row says. The train merges into `develop` after #388, the migrations alone; then GitHub shows every pull
request it carries as merged.

Merge each with a **merge commit, never a squash**: every child already holds its parent's commits, and a squash would
make each child replay them and conflict. When a base merges, GitHub retargets its children to `develop`. A pull
request merges only after the one it stands on.

```
develop
├─ #301  fee-tiered-hint-d11-copy (Abed, BF-35)                                   on its own
├─ migrations: #306 0126 → #318 0127 → #319 0128 → #329 0129 → #330 0130 → #372 0131 → #376 0132 → #388 0133
└─ #304  billing-foundation (BF-01, 02, 03, 43, 61)
   ├─ #305 → #308  the «إصدار مطالبة» flow, one draft (Abed, BF-30, BF-31)
   └─ #307  payer-review-rules (BF-73, 20, 60, 2A; holds 0126)
      └─ #320  fee-types-planner (BF-27/28, 62, 11; holds 0127, 0128)
         ├─ #344 → #345 → #347 → #348 → #350 → #355 → #358 → #359      the «إصدار مطالبة» form (Abed, BF-31…36);
         │    │                                                            #344 holds #305/#308, #347 #346, #350 #349,
         │    │                                                            #355 #352, #358 #354: merge those first
         │    └─ #362 → #363 → #364 → #375 (draft)                        fines BF-41, payers export, BF-77 (Abed)
         └─ #331  charges-issue (BF-12, 21, 29; holds 0129, 0130)
            ├─ #346 → #349   preview v2 (Abed, BF-33)
            ├─ #352 → #353 → #354   unit types, one person, places (Abed, BF-24/25/26)
            └─ #341 → #342 → #343 → #351 → #356   payments and every reader of what is owed (BF-13, BF-14)
               ├─ #366 (draft) → #373 → #374 → #389   BF-14's rest, credits (BF-74; holds 0131), BF-83 (holds 0133)
               └─ #357 → #360   BF-76, the late penalty (BF-42)
                  ├─ #371   the penalty on every screen (Abed, BF-44)
                  └─ #361 → #365 → #367 → #368 → #369 → #370 → #377   BF-75, 23, 82, 81, 79, 78, 80 (holds 0132)
                     ├─ #380   BF-85
                     ├─ #381   BF-84
                     └─ #378 → #379 → #382 → #383 → #384 → #385 → #386 → #387   BF-63, the matrix (BF-70; #383 holds
                                                                                #352–#354), BF-86, BF-87
```

**Where the branches meet, and what each meeting needs** (each is a commit on the later pull request, or on the merge
into `develop`, with its tests run):

| Meeting | What to do |
|---|---|
| #371 meets #377 and #380 | `penaltyReading` in #371 must pass the municipality's holidays (BF-80) and each charge's `source` (BF-85) to `latePenaltyOf`, or the screens show a different figure from the nightly job. **Done on the train:** `billChargeLines(row, now, holidays)`, with `readPublicHolidays` shared by the job and the three readers, and receipts only, as the job reads them. BF-44's and BF-79's two «شطب» of one charge became one: BF-79's line action, with BF-44's wording on a penalty. |
| #366 meets #380 | The sources #366 writes for old debts («ARR-») and request fees must be the ones `UNPENALISED_DIRECT_SOURCES` names; a mismatch makes old debts draw art. 109 twice (BF-85). **Checked on the train:** `ARREARS` and `REQUEST`, as named. |
| #375 meets #382–#385 | The FLAT cells held as `it.failing('… (BF-77)')` in the matrix must pass: flip them to `it`. **Done on the train**, and the matrix passes on Postgres 17. |
| #378 meets #389 | **Done on the train.** The rules doc's §12.4 said «دمج ملف فيه رصيد دائن مفتوح يُرفض حتى الآن (BF-83)»; after #389 the merge carries the credit. Rewrite that sentence (and add the carried credits to «دمج ملفين» in §12). |
| #387 meets #388 | 0132's header comment says a settled bill is never reopened; BF-87 reverses that. Applied migrations are never edited, so the rule lives in the rules doc §10.1 and open-decisions §32; nothing to change in SQL. |
| Any two siblings | The docs' «Last verified» lines conflict. Keep both entries; split the line on `` ; `branch` ( ``, never on `` ; ` `` (an entry can hold `` ; `symbol` ``). |

The expenses seeded-category spec fails on a branch that holds 0131 without #374 (it expects `CREDIT_REFUNDS`); it
passes once #374 is in.

## 3. The releases to `main`

A release is the pull request of [CLAUDE.md](../CLAUDE.md#git): `develop` → `main`, one human approval, then CI and the
audit, the backup, production's migrations (staging first, then production), and the API's candidate and cutover. "Staging first" is the pipeline's own step against the staging **database** ([database-environments.md](database-environments.md)); it is not a walked environment, and with no staging environment (§5) whether that step still runs is a fact to read from the first release's logs, not to assume.
**None of it is done by an agent**: a person approves and merges each step and reads its logs.

| | Holds | Before it | After it, check |
|---|---|---|---|
| **B0** | Not billing: 0124/0125 and the System Admin console | its own plan | `main` holds 0125 and registry `0002`. Billing's numbers start at 0126, so these go first. |
| **B1** | #304 and #307: the strict scope reader (BF-02), the lists that survive an unreadable scope (BF-73), «متأخرة» by the municipal day, the payer table, vacancy relief by the year and its worklist | migration **0126** alone, as `chore/migration-0126` to `main` | the notices list and «فواتير تأثّرت بتصحيحات» load; «شغور بحاجة إلى تأكيد» shows the count of §4's query 4. The field round that renews the year's «تأكيد الشغور» can start here, before the first run of 2027. |
| **B2** | Migrations **0127 → 0136**, one pull request each, in order | B1 live | each Deploy Backend log says `applied 01NN_… to tenant_<slug>` for **every** municipality and `Production healthy after cutover`. |
| **B3** | The code of §2 and the billing release fixes | the pre-flight counts (§4) read and kept in the pull request; the test pass (§5) with evidence; **the legal adviser's confirmation of D14 and S9** (BF-71); every meeting of §2 resolved | the counts again: notice bills still 0, `fee_charges` 0 until a manager issues; the nightly jobs' first night (`FEE_LATE_PENALTIES_RUN` in the audit log, the recurring run's line); one bill paid at the counter, its receipt's «تفصيل الفاتورة», `/metrics` and health green. |
| **B4** | BF-15: the shared unit bill and the JSON-line readers retired; any destructive DDL in its own migration | B3 live, and §4's query 2 on production shows no row in the old shapes | as BF-15's ticket says. |

**Why B1 holds #307 and not #304 alone.** A rollback returns to the previous build. Once B3 writes notices with the new
scope keys, the build it rolls back to must refuse them (BF-02) **and** keep listing the notices that hold them
(BF-73, commit `bddc628c`, in #307). Without BF-73, one such notice breaks «إشعارات الرسوم», the duplicate check and
«فواتير تأثّرت بتصحيحات». #307 also turns on vacancy relief by the year (BF-2A); production holds no notice bills, so
it changes no amount, and its worklist is needed before 2027 anyway.

**How a migration reaches `main` alone.** As for 0060 and 0061: a branch built from `main` holding the one migration
directory (not `schema.prisma`, so the code release merges clean), with any spec that pins a list of guarded tables
carried along byte-identical to `develop`'s (0129 and 0131 add `_no_truncate` guards, which
`append-only-truncate.integration.spec.ts` lists). Trial the later release with `git merge-tree --write-tree` against
`develop` first.

**What the migrations do to a running build.** Each is additive for the build before it. The repo's scanner
(`destructive-sql.mjs`) blocks none of them; it warns of plain `CREATE INDEX` (a short write lock on `fee_notices`,
`property_entries`, `building_units`, `citizen_payments`) and of 0131's `DROP CONSTRAINT`, which is on 0129's own new
table. **0129 swaps the unique key of `citizen_payments`** from (person, notice, period) to (person, notice, period,
`billSequence`); `billSequence` defaults to 1 and the build before it writes only 1, and no code on `develop` names
the old key in an `ON CONFLICT` or reads it from a `P2002`, so the old build keeps its one bill per person per notice
per period. Run B2 after hours all the same.

**Rollback.** `rollback-production.yml` returns the box to the previous build and leaves the schema alone.

- B1 → B0: safe; 0126 only adds an enum value the old build never writes.
- B2: migrations are never rolled back; a failed one rolls back its own transaction and the deploy stops (fix
  forward with 0134).
- B3 → B1's build: safe by design, because B1 has BF-02 and BF-73. What B3 wrote stays: charges, fines, credits,
  holidays, penalties. B1's build does not read `fee_charges`, so while rolled back the counter shows a bill's total
  and not its lines, the nightly penalty stops (the next night after the return to B3 catches up: BF-87), and
  credits cannot be used or paid out. **A receipt taken on a B3 bill while rolled back writes no
  `payment_allocations` row** (nothing in the database ties the two), so after the return that bill's paid amount
  and its charges disagree: stop collecting on bills raised by B3 while rolled back, or list those receipts for a
  repair. Roll back only for an outage, and come back by re-releasing B3.
- B4 has no rollback once its destructive migration has run.

## 4. The production pre-flight counts (BF-71, read-only)

Through `psql service=prod_ro` once a person has opened the tunnel; the views read `tenant_albazourieh` only, so
معركة's figures need either a view added to `scripts/db/setup-claude-ro.sql` (a decision of its own) or a person on the
box. Counts only: nothing leaves production (non-negotiable 4), and no query selects a name, a number or a note. Put
the output in B3's pull request. Queries 4 and 5 are the ones that were run for BF-2A and BF-62 on 2026-12-03.

```sql
-- 1. Notice bills. Must be 0, as the product owner said; if not, the release stops and the backfill question reopens.
SELECT count(*) AS bills,
       count(*) FILTER (WHERE "feeNoticeId" IS NOT NULL) AS notice_bills,
       (SELECT count(*) FROM readonly_claude.fee_notices) AS notices,
       (SELECT count(*) FROM readonly_claude.payment_transactions) AS transactions
  FROM readonly_claude.citizen_payments;

-- 2. Every bill, by kind and status: the readers of B3 must show each of these. (The view has no `arrearsLineId` or
--    `invoiceNumber`, so old debts and request bills cannot be told apart here; with 0 bills this is moot.)
SELECT CASE WHEN "feeNoticeId" IS NOT NULL THEN 'notice' ELSE 'old debt, request or direct' END AS kind,
       "paymentStatus"::text AS status,
       count(*), sum(amount) AS billed, sum("paidAmount") AS paid
  FROM readonly_claude.citizen_payments
 GROUP BY 1, 2 ORDER BY 1, 2;

-- 3. Open cards on each person's newest filing, by base: a card bills as its base until a unit type is set (0128).
WITH newest AS (
  SELECT DISTINCT ON (r."citizenId") r.id
    FROM readonly_claude.registrations r
    JOIN readonly_claude.citizens c ON c.id = r."citizenId" AND c."isActive" AND c.kind::text = 'CITIZEN'
   ORDER BY r."citizenId", r."submittedAt" DESC, r.id DESC
)
SELECT pe."propertyType"::text AS kind, coalesce(pe."unitType"::text, '-') AS base, count(*) AS open_cards,
       count(*) FILTER (WHERE NOT EXISTS (
         SELECT 1 FROM readonly_claude.building_units bu
          WHERE bu."propertyEntryId" = pe.id AND bu."endedAt" IS NULL AND bu."unitId" IS NOT NULL)) AS no_census_unit
  FROM readonly_claude.property_entries pe JOIN newest n ON n.id = pe."registrationId"
 WHERE pe."endedAt" IS NULL
 GROUP BY 1, 2 ORDER BY 1, 2;

-- 4. Flats claiming vacancy relief, and how many hold a confirmation of this year (BF-2A).
WITH standing AS (
  SELECT DISTINCT ON (c."unitId") c."unitId", c."observedAt"
    FROM readonly_claude.unit_vacancy_confirmations c WHERE c."endedAt" IS NULL
   ORDER BY c."unitId", c."observedAt" DESC
), flats AS (
  SELECT u."unitStatus"::text AS status, s."observedAt" AS observed,
         EXTRACT(YEAR FROM ((s."observedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Beirut'))::int AS yr
    FROM readonly_claude.units u
    JOIN readonly_claude.buildings b ON b.id = u."buildingId"
    LEFT JOIN standing s ON s."unitId" = u.id
   WHERE u."unitType"::text NOT IN ('PILOTIS', 'EMPTY_FLOOR')
     AND b."lifecycleStatus"::text IN ('UNDER_CONSTRUCTION', 'IN_USE', 'DERELICT', 'WAR_DAMAGED_UNINHABITED')
     AND NOT EXISTS (SELECT 1 FROM readonly_claude.unit_occupancies o
                      WHERE o."unitId" = u.id AND o."toDate" IS NULL AND o.role::text IN ('TENANT', 'FREE_OCCUPANT'))
     AND (s."observedAt" IS NOT NULL OR u."unitStatus"::text IN ('VACANT', 'UNDER_CONSTRUCTION'))
)
SELECT count(*) AS claim_relief,
       count(*) FILTER (WHERE yr = EXTRACT(YEAR FROM now() AT TIME ZONE 'Asia/Beirut')) AS confirmed_this_year,
       count(*) FILTER (WHERE yr IS DISTINCT FROM EXTRACT(YEAR FROM now() AT TIME ZONE 'Asia/Beirut')) AS held
  FROM flats;

-- 5. Files whose open cards sit on an older filing (BF-62; the repair of 2026-12-03 was two cards).
WITH regs AS (
  SELECT r.id, r."citizenId",
         row_number() OVER (PARTITION BY r."citizenId" ORDER BY r."submittedAt" DESC, r.id DESC) AS rank
    FROM readonly_claude.registrations r
    JOIN readonly_claude.citizens c ON c.id = r."citizenId" AND c.kind::text = 'CITIZEN'
)
SELECT count(DISTINCT g."citizenId") AS files, count(*) AS open_cards_on_older_filings
  FROM readonly_claude.property_entries pe JOIN regs g ON g.id = pe."registrationId"
 WHERE pe."endedAt" IS NULL AND g.rank > 1;

-- 6. Notices: how many, live or stopped, and the scope keys they hold.
SELECT "isActive", basis::text, bearer::text, frequency::text, "targetType"::text, count(*)
  FROM readonly_claude.fee_notices GROUP BY 1, 2, 3, 4, 5 ORDER BY 1, 2, 3, 4, 5;
-- (The view has no `scope`, so the scope keys cannot be read here.)

-- 7. Units with more than one current owner. (The view has no `ownerBillingMode`, so the mode cannot be split out.)
SELECT count(*) FILTER (WHERE owners > 1) AS units_with_2plus_current_owners,
       count(*)                           AS units_with_a_current_owner
  FROM (SELECT "unitId", count(*) AS owners FROM readonly_claude.unit_occupancies
         WHERE "toDate" IS NULL AND role::text = 'OWNER' GROUP BY 1) x;
```

**Counted 2026-12-08, through `prod_ro` with the tunnel a person opened, `tenant_albazourieh` only:**

| Query | Result |
|---|---|
| 1 | **0 bills, 0 notice bills, 0 notices, 0 payment transactions.** The release has nothing to backfill, B3 changes no existing amount, and B4's "no row in the old shapes" holds today by being empty. |
| 2 | no rows (no bills) |
| 3 | 1,802 open cards on a newest filing are a مبنى (1 with no census unit) and 109 are a منزل «بيت مستقل» (all 109 with no census unit): all bill as their base until a unit type is set |
| 4 | 569 flats claim vacancy relief; 315 hold a confirmation made in 2026; **254 would be held** if a run were judged now. Unchanged since 2026-12-03. All 569 are held in 2027 until confirmed again. |
| 5 | 2 files keep 2 open cards on an older filing, as on 2026-12-03 (the BF-62 repair is still to do, by hand) |
| 6 | no notices |
| 7 | 11 units have two or more current owners, of 1,992 with a current owner (the mode is not readable) |

**The views are stale.** `readonly_claude` is `SELECT *`, which freezes the column list when a view is created, so a
column added since is missing from it (`citizen_payments.cancelledAt`, `arrearsLineId`, `invoiceNumber`;
`fee_notices.scope`; `units.ownerBillingMode`, and every column of the sprint's tables). Rebuilding them is
`scripts/db/setup-claude-ro.sql`, run by a person on the box; it is not done here. The rows are live, so a count
over the columns the views do have is exact. معركة is not covered by any view.

Not counted here: the shared unit bills' debtor rows (`citizen_payment_debtors` has no view), which B4 needs and query 1
bounds (a debtor row hangs off a notice bill).

## 5. The test pass on `develop` and the local database (BF-71, before B3)

**Decided 2026-12-10 (the user): there is no staging environment, and none is coming soon.** Everything is tested on
`develop` against the local database. The sprint went into `develop` on the train's own checks (2026-12-08): typecheck,
lint, the unit and integration suites on a throwaway Postgres 17, and a rendering of `fees/holidays` and `fees/types`.
The walk below is what is still owed before B3 reaches `main`. It proves less than a staging run would: the local
database is small and synthetic, so the production pre-flight counts (§4) carry the weight a staging copy would have,
and B3's first night on production is read closely (§3, "After it, check").

**Preconditions.** The backend and frontend run from `develop` (head `360f41a5` or later) against the local Docker
database (`apps/backend/.env` pinned to `municipality_db_local`, non-negotiable 1), with 0126–0136 applied by
`pnpm db:deploy:local` and the repository's synthetic seed (`pnpm db:seed`, `pnpm db:seed:census`), never real
citizens (non-negotiable 4). Walk it in Arabic, then again in English. Attach evidence per box to B3's pull request; a
step skipped is named, not implied.

- [ ] **Citizen files** with the new card types (BF-23): a flat by real type, a house, land, a co-owned flat; the census card picker's «إضافة وحدة» (BF-82).
- [ ] **«إصدار مطالبة», each kind:** رسم under each basis (FLAT, PER_UNIT, PER_AREA, TIERED_AREA), تكليف مباشر, غرامة.
- [ ] **Each «من يدفع» preset:** الشاغل الفعلي، المالك، المستأجرون فقط، الشاغلون بتسامح فقط، الوحدات الشاغرة, and a custom choice.
- [ ] **Targets:** one person with his units; a unit type; a zone; a list of أرقام عقارات (including one with nothing on it); the review's figures against a hand count; a duplicate notice; a notice that bills nobody.
- [ ] **A fine** recorded with its reference, approved by the manager, paid; one cancelled with a reason.
- [ ] **The late penalty** with the clock moved (or a due date set in the past): 2% after the deadline, 4% a month later, a holiday that moves the deadline, a fee paid in full on a missed night (BF-87).
- [ ] **A sale** with «براءة ذمة» refused for the seller's unpaid charge, and without one: the buyer's file shows «ديون على الوحدة من مالك سابق».
- [ ] **The counter:** a part payment, a full one, a bulk settlement, a reversal, «شطب البند», the receipt's «تفصيل الفاتورة», «المستحق على عقار».
- [ ] **Credits:** a paid charge lowered from «فواتير تأثّرت بتصحيحات», the credit used at the counter, paid out by voucher; «دمج ملفين» of a file with a credit, and its undo.
- [ ] **The nightly run** on a recurring notice: a new period charged once; a flat whose occupancy began mid-period charged the months left, one occupied before the period charged the whole (S10).

Then the written report (BF-71): what was walked, what failed, the tickets opened. B3 waits for no open P0 or P1
`found-in-sprint` ticket.

## 6. Open before B3

These are not settled by this file; each is a person's call.

- **When B1 can go: decided 2026-12-08 (the user).** The sprint goes into `develop` with the console, and the next
  release to `main` takes both. There is no B1 cut from `main`.
- **A credit and the late penalty: closed 2026-12-09 (BF-89, plan §8).** Found on the train: the nightly job read a
  fee's payments through `payment_allocations JOIN payment_transactions`, so a credit used on a charge (0131, BF-74),
  whose allocation has no receipt, was not seen; the penalty ran on the whole fee, and a credit that paid a fee in full
  after its deadline left no penalty at all. Decided with the per-billing penalty: an allocation with no receipt counts
  from its own `createdAt`, one with a receipt from the receipt's `occurredAt`. The job's two queries and the bill's
  screen (`billChargeLines`) read it the same way, pinned by `scenarios/late-penalty-per-billing.integration.spec.ts`.
  Migration 0134 (the per-billing switch and rate) ships before the code that reads it, like every migration here.
- **The legal adviser's confirmation** of D14 (a periodic fee falls on whoever holds the unit when it falls) and S9.
- **Readings for the product owner** (plan §8 and §11): a receipt dated before a counted month lowers the penalty; a
  «شطب» of a penalty ends art. 109 on that fee (no amnesty to a date); a card-only co-owned house has no أسهم; a FLAT
  notice aimed at a category reaches estates and institutions.
- **The drafts** #366 and #375 out of draft. Their meetings of §2 are done on the train.
- **معركة's counts** (§4): a wider read-only view, or a person on the box.

## 7. After B3

Read the Deploy Backend log end to end (the backup's row count, each `applied`, `Production healthy after cutover`),
then `pnpm db:status:production` through CI, then §4's queries again, and record the figures in
[billing-charges-plan.md](billing-charges-plan.md) §10 with the date. Bump the «Last verified» line of every doc the
release touched ([CLAUDE.md](../CLAUDE.md#keeping-the-docs-true)), and mark D5 superseded in
[fees-system-rearchitecture-specification.md](fees-system-rearchitecture-specification.md) once B4 retires the shared
unit bill.
