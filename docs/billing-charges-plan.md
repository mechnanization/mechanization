# Billing charges: the plan for «MECH Sprint 5 – Billing»

Last verified against the code: `feat/fx-25-vacancy-report-screens` (D3-702 FX-25), 2026-12-11 (§3.4: what the screens say of a report); `feat/fx-24-vacancy-writers` (D3-701 FX-24), 2026-12-11 (§3.4: who writes a report, D8c); `feat/fx-23-vacancy-readers`, 2026-12-11 (§3.4: a vacancy report awaiting confirmation proves no relief, D-5); working tree on `develop@d89f02a2`, 2026-12-10 (§3.5 records the persistent first assessment (0136) and bases proration on unit history for every recurring run); `fix/billing-first-bill-empty-period`: §3.2's write path, the people a bill is written for held until it commits, so a merge or an archive cannot land between the read and the insert (review of 2026-12-10, BF-12), 2026-12-10; `fix/billing-first-bill-empty-period`: §8, a penalty the night lowered to nothing is judged again, so a day listed and then taken off brings it back on the same row and reopens a settled bill (review of 2026-12-10, BF-87), 2026-12-10; `fix/billing-first-bill-empty-period` (on `develop@d89f02a2`): §3.5, a period whose first night found nothing to bill raises its first bill as a supplementary charge — the months left and the due date counted from the day it is raised (review of 2026-12-10), 2026-12-10; `feat/penalty-choice` (on `develop@f61903fe`, migration 0134): §8, the penalty chosen per billing at a rate the municipality sets, each bill keeping its own, and a credit's part of a fee counted from the moment it was applied (BF-88, BF-89, BF-90), 2026-12-09; `docs/billing-release-plan` (on `fix/billing-penalty-missed-nights`): §10's release order points to the release plan, which holds BF-73 in the first release, 2026-12-08; `fix/billing-penalty-missed-nights` (on `fix/billing-newest-filing-tie-break`): §8, a fee paid in full during missed nights still draws its penalty and a PAID bill reopens for it, a day taken off the holiday list reaches a settled bill, the night of the 1st closed; §11 and §12.3/§12.7 (BF-87), 2026-12-08; `fix/billing-newest-filing-tie-break` (on `chore/billing-matrix-slice-5`): BF-86 fixed in §11 and §12.7, the tie case in §12.2 held, 2026-12-08; `chore/billing-matrix-slice-5` (on `chore/billing-matrix-slice-4`): §12, the matrix's fifth slice, the invariants after every step, thirteen months, money, races and a 5,000-household town (§12.1 to §12.7); BF-86 and BF-87 in §11 and §8 (BF-70), 2026-12-07; `chore/billing-matrix-slice-4` (on `chore/billing-matrix-slice-3`): §12, the matrix's fourth slice, each target × the other bases, a union and its intersection, the kinds of file, 2026-12-07; `chore/billing-matrix-slice-3` (on `chore/billing-matrix-slice-2`, `feat/billing-place-filters` merged in): §12, the matrix's third slice, unit types, the place and one person, 2026-12-07; `feat/billing-place-filters` (on `feat/billing-one-person-scope`, BF-26): §5.1's `zoneIds` and `propertyNumbers` built, 2026-12-06; `feat/billing-one-person-scope` (on `feat/billing-unit-type-targets`, BF-25): §5.1's `unitIds` built, one person's units and kinds, 2026-12-05; `feat/billing-unit-type-targets` (on `feat/billing-charges-issue`, BF-24): §5.1's `unitTypeIds` built, with the rule for what a unit's type is, 2026-12-05; `chore/billing-matrix-slice-2` (on `chore/billing-matrix-slice-1`): §12, the matrix's second slice, and the FLAT cells held as `it.failing` until BF-77 (BF-70), 2026-12-07; `fix/billing-direct-penalty-source` (on `feat/billing-public-holidays`): a `DIRECT` charge penalised by its `line.source` (BF-85, §8, §11), 2026-12-07; `chore/billing-matrix-slice-1` (on `docs/billing-rules-rewrite`): §12, the test matrix and its first slice (BF-70), 2026-12-07; `docs/billing-rules-rewrite` (on `feat/billing-public-holidays`): BF-84 and BF-85 in §11, found writing BF-63, 2026-12-07; `fix/billing-habitable-again-months` (on `feat/billing-public-holidays`): a flat read habitable again charged the months left (BF-84, §3.5), 2026-12-07; `feat/billing-public-holidays` (on `fix/billing-fee-type-report-legacy`, `chore/migration-0132` merged in): «العطل الرسمية» and art. 107's deadline moved past a listed day (BF-80, §8, §11), 2026-12-06; `fix/billing-fee-type-report-legacy` (on `feat/billing-charge-write-off-payer`): the fees by type (`GET fee-types/revenue`, «الرسوم حسب النوع») and the once-per-type check reading every notice's bills from before 0129 (BF-78, §3.6, §11), 2026-12-06; `feat/billing-charge-write-off-payer` (on `fix/billing-unit-delete-fines`): the cash page offers «شطب البند» on one charge; «دفعها شخص آخر» is #366's (BF-14), not this branch's (BF-79, §2.3, §11), 2026-12-06; `fix/billing-unit-delete-fines` (on `fix/billing-card-census-add-type`): a unit named by a violation fine, approved or not, is refused by every path that deletes it, `UNIT_HAS_VIOLATION_FINES` (BF-81, §11), 2026-12-06; `fix/billing-card-census-add-type` (on `feat/billing-card-unit-types`): the census card picker's «إضافة وحدة» files a new unit under the type chosen, and its tiles name units by type (BF-82, §11), 2026-12-06; `feat/billing-card-unit-types` (on `fix/billing-unit-delete-charges`): a citizen's cards filed by real unit type (BF-23), أسهم on a منزل left for the product owner and the census card picker's «إضافة وحدة» found by base only (BF-82, §11), 2026-12-06; `fix/billing-unit-delete-charges` (on `feat/billing-late-penalty`): a unit with charges is refused by every path that deletes it, `UNIT_HAS_CHARGES` (BF-75, §11), and `violation_fines.unitId` found the same way (BF-81, §11), 2026-12-06; `feat/billing-late-penalty` (on `fix/billing-supplementary-due-date`): the art. 109; `feat/billing-late-penalty-screens` (on `feat/billing-late-penalty`, BF-44, §8): the penalty on every screen and its read-time figures (months, rate, deadline, frozen) and the summary's penalty line, 2026-12-06; `feat/billing-late-penalty` (on `fix/billing-supplementary-due-date`): the art. 109 late penalty kept nightly — the deadline, the months, the unpaid amount by the receipts' own dates, a penalty lowered by a receipt dated before a month it counted, the job, its audit rows and event (BF-42, §8, §11), 2026-12-06; `fix/billing-supplementary-due-date` (on `feat/billing-owed-reports`): a supplementary bill's due date, the period's own grace from the day it is raised (BF-76, §3.5, §9, §11), 2026-12-06; `feat/billing-corrections-by-charge` (BF-14, items 3 and 4): a previous holder's debt paid from the owner's file with the payer recorded (§3.1), and an old debt, a request's fee and a «تكليف مباشر» each written as one person-level `DIRECT` charge (§2.3), 2026-12-06; `feat/billing-corrections-by-charge` (on `feat/billing-owed-reports`, with `feat/billing-place-filters` merged in; BF-14, the rest): «فواتير تأثّرت بتصحيحات» judging TIERED and paid bills by charge, and the registers' rows opening onto their bill's charges (§2.3), 2026-12-06; `feat/billing-owed-reports` (on `feat/billing-charge-screens`): the invariant across the readers of what is owed and the printed receipt's «تفصيل الفاتورة» (BF-14 part 4, §2.3), the BF-13 finding on a charge's «شطب» in the reports checked (§11), 2026-12-06; `feat/billing-charge-screens` (on `feat/billing-bill-charge-lines`): the screens of part 2 — a bill's lines on the citizen file, the cash and settle pages and the portal, «ديون على الوحدة من مالك سابق» on the file and «ملفّي», what a parcel owes by charge, the approval dialog listing a refused clearance's bills (BF-14 part 3, §2.3, §3.1), 2026-12-05; `feat/billing-bill-charge-lines` (on `feat/billing-owed-reads-charges`): a bill's charges in every bill view, «ديون على الوحدة من مالك سابق», a refused «براءة ذمة» naming its bills (BF-14 part 2, §2.3, §3.1), 2026-12-05; `feat/billing-owed-reads-charges` (on `feat/billing-payments-settle`): what a parcel owes read from its charges, «براءة ذمة» naming them, «دمج ملفين» moving charges (BF-14 part 1, §2.3), §11's findings, 2026-12-05; `feat/billing-payments-settle` (on `feat/billing-charges-issue`): payments settling charges, the third-party payer and «شطب» of one charge (BF-13, §2.3), §11's findings, 2026-12-05; `feat/billing-charges-issue` (on `feat/billing-fee-types-planner`, with `chore/migration-0129` and `chore/migration-0130` merged in): the charge tables and fines (0129 BF-10, 0130 BF-40, §10), the issue, preview and recurring run writing charges (BF-12, §2.3, §3.2, §3.5), a FLAT notice aimed at a type by the payer table (BF-21, §2.2), the fee type on a notice (BF-29, §3.6), §11's findings, 2026-12-04; `feat/billing-fee-types-planner` (on `feat/billing-payer-review-rules`, with `chore/migration-0127` and `chore/migration-0128` merged in): the fee type catalogue (BF-27, BF-28, §6), the charge planner (BF-11, §3.2), a second filing carried forward (BF-62, §3.7), §10's numbers and keys, 2026-12-04; `feat/billing-payer-review-rules` (on `feat/billing-foundation`, with `chore/migration-0126` merged in): the readers of an unreadable scope (BF-73), the payer table (BF-20), two occupants a review conflict (BF-60), vacancy relief by the year and its renewal, worklist and count (BF-2A), the migration numbers moved up by one (§10), BF-62's design (§3.7), the production counts for BF-2A and BF-62, 2026-12-03; `feat/billing-foundation` (on `develop@e503633c`), 2026-12-03.; `feat/billing-merge-carries-credits` (on `feat/billing-credits-screens`, `chore/migration-0133` merged in): «دمج ملفين» carries every credit of the absorbed file with its uses, and its undo carries them back (0133), under both people's credit locks taken first (`lockCitizenCredits`); the preview's `creditsCarried`; a refund whose credit moved while it waited refused (`CREDIT_MOVED`); `MERGE_ABSORBED_HAS_CREDIT` gone (§2.4, §11, BF-83), 2026-12-08; `feat/billing-credits-screens` (on `feat/billing-credits`): the credit screens — «تخفيض البند» on the corrections list, the credit at the counter and in bulk settlement, «صرف رصيد دائن», and the credit on the file, the portal and «المستحق على عقار» (§2.4, BF-74 part 2), 2026-12-06; `feat/billing-credits` (on `feat/billing-corrections-by-charge`, `chore/migration-0131` merged in): credits on a file, the server half — «تخفيض البند», «استعمال الرصيد الدائن», «صرف رصيد دائن» and the merge's refusal (§2.4, BF-74 part 1), 2026-12-06; `feat/billing-charges-issue` (on `feat/billing-fee-types-planner`, with; `feat/billing-preview-left-out` (on `feat/billing-preview-v2`, BF-33 partly, the rest of §5.2): the units left out by reason as paged lists, the breakdown by zone, and the preview's measured time on 5,000 households, 2026-12-05; `feat/billing-preview-v2` (on `feat/billing-charges-issue`, BF-33 partly): §5.2 — what the preview v2 built (the people reached and billed with the reason for the rest, the charges by payer role, unit type, property kind and state, a paged and searchable list of payers, one payer's charges unit by unit) and what it did not, 2026-12-05; `feat/billing-flat-payer-step` (on `feat/billing-payers-export`, BF-77): «من يدفع» under a FLAT notice aimed at units, and its states stored, compared and warned of (`feeStatesApply`, §2.2, §11), 2026-12-06; `feat/billing-payers-export` (on `feat/violation-fines-screens`, BF-33a): §5.2's one-call export of the payers list, `POST fees/notices/preview/payers/export`, built and no longer the cost that matters, 2026-12-06; `feat/violation-fines` (on `feat/claim-review-final`, BF-41, the screens): §7's screens built — «غرامة مخالفة» as `fees/new?kind=fine`, «غرامات المخالفات» (`fees/fines`) and «أنواع المخالفات» (`fees/violation-types`), the bill's mark everywhere a bill shows; apps/frontend/CLAUDE.md has the detail, 2026-12-06; `feat/violation-fines` (on `feat/claim-review-final`, BF-41, the server half): §7 built on the server, 2026-12-06; `feat/claim-review-final` (on `feat/billing-preview-places`, BF-34): the preview carries `chargedUnits` so the review does no arithmetic, 2026-12-06; `feat/billing-preview-places` (on `feat/claim-step-who-places`, BF-33): the preview names what a notice does not aim at (`NOT_TICKED`, `UNCONFIRMED_TYPE`, `OUTSIDE_PLACE`, `NOT_CHOSEN`) and re-measured at 5,000 households, 2026-12-06; `feat/claim-step-who-places` (on `feat/claim-review-left-out`, with BF-24 to BF-26 merged in; BF-32): the step «على من» built over §5.1's scope — see apps/frontend/CLAUDE.md, 2026-12-06

The design the billing sprint builds against (Jira sprint 346, tickets labelled `billing-sprint`, ids `BF-xx`). The
decisions it carries out, who took them and when, and the law behind them are in
[open-decisions.md §32](open-decisions.md#32-billing-unit-charges-إصدار-مطالبة-and-غرامة-decided-2026-12-01-and-2026-12-03).
Today's engine, which this replaces piece by piece, is described in
[fees-system-rearchitecture-specification.md](fees-system-rearchitecture-specification.md) and in the «Co-owner
billing» to «من يشمل الإشعار» sections of [apps/backend/CLAUDE.md](../apps/backend/CLAUDE.md).

**Status.** A plan. Built: the foundation — the strict scope reader (BF-02), «متأخرة» by the municipal day
(BF-43), an area of 0 and a closed file's notice (BF-61), and the scenario harness (BF-03,
[apps/backend/src/application/features/fees/scenarios/](../apps/backend/src/application/features/fees/scenarios/README.md))
— and on top of it the readers that list notices (BF-73, §5.1), the payer table (BF-20, §4), two occupants as a review
conflict (BF-60, §4) and vacancy relief by the year (BF-2A, §3.4); then the fee type catalogue (0127, BF-27, BF-28,
§6), the unit type on cards (0128, BF-22's columns), the charge planner (BF-11, §3.2) and a second filing carried forward (BF-62, §3.7); then the charge
tables (0129, BF-10) and the fines' tables (0130, BF-40, no route yet), and the issue, the preview and the recurring run
writing unit charges grouped into bills (BF-12, §2.3), a FLAT notice aimed at a type charging whoever bears a unit by the
payer table (BF-21, §2.2), and a notice's fee type deciding once per period across notices (BF-29, §3.6); then
payments settling charges, a third-party payer and «شطب» of one charge (BF-13, §2.3); then what a parcel owes read
from its charges and «دمج ملفين» moving them (BF-14 part 1, §2.3); then a bill's charges in every bill view, the
previous holder's debts on the owner's file and a refused «براءة ذمة» naming its bills (BF-14 part 2, §2.3, §3.1),
and the screens that show them (BF-14 part 3); then the invariant that every reader of what is owed agrees with the
charges, and the printed receipt listing them (BF-14 part 4); then a supplementary bill's due date (BF-76, §9); then
the late penalty of art. 107 and 109, kept by a nightly job (BF-42, §8); then a charged unit refused by every path
that deletes it (BF-75, §11); then a citizen's cards filed by real unit type, which BF-24 reads (BF-23, 0128). The rest of BF-14 (the registers listing
charges, the corrections list judging TIERED and paid bills by charge), the
JSON readers' retirement (BF-15), fines' routes and scope v2 are still to
come (the manager's list of public holidays came with BF-80, §8), and nothing here describes production.

---

## 1. Why the atom changes

Today a bill is one row per person, notice and period (`citizen_payments`, unique on citizen × notice × period), and
the units it charges are text lines in its `assessment` JSON. Only `TIERED_AREA` shared bills are per unit, so two
models run side by side. What that costs:

- **A unit can be charged twice in one period.** A flat sold or re-let mid-period is charged again, in full, to the
  newcomer, because nothing records that the unit was already charged (audit finding 2).
- **What a property owes is estimated, not known.** «المستحق على عقار» splits a person's bill across their parcels by
  `parcelShareOf` (unit count, or area × share). «براءة ذمة» would rest on it.
- **A part-payment cannot be traced to a flat, and a correction can only cancel the whole bill** (finding 4).
- **The new rules need per-unit facts:** the late penalty, the supplementary charge and «once per fee type» all
  need them, and today they exist only as JSON text.

So the atom becomes **a charge: one unit × one fee type × one period, naming who is liable** (D13). The debt stays a
person's, because Law 60/1988 art. 4 makes the fee the occupant's and art. 102 draws the roll on the situation at a
date. A bill is a grouping of one person's charges, and a payment settles specific charges.

## 2. The charge model

### 2.1 Tables (BF-10, BF-27, BF-40)

All tenant tables, written in the migrations of §10.

**`fee_types`** «أنواع الرسوم» (BF-27). `id`, `nameAr`, `nameEn`, `legalBasis` (text: «القانون 60/1988، المادة 3»),
`frequency` (`FeeFrequency`; one per type, S5), `defaultBearer`, `defaultBasis`, `lateFeeApplies` (the art. 109 flag;
false for a fine), `revenueArticle` (the budget code it reports under), `isActive`, `isSystem`, `sortOrder`, audit
columns. A notice carries `feeTypeId` (nullable while old notices exist; required on new ones by the API).

**`fee_charges`** (BF-10). One row per unit, fee type, period and liable person.

| Column | Meaning |
|---|---|
| `id` | |
| `kind` | `PERIODIC` (a notice's period), `SUPPLEMENTARY` (D7), `DIRECT` («تكليف مباشر»), `FINE` (a violation, BF-41), `LATE_PENALTY` (art. 109, BF-42) |
| `feeTypeId`, `feeNoticeId` | `feeNoticeId` null on a direct charge or a fine |
| `periodKey` | as today (`2027`, `2027-03`, `2027-H1`, `ONCE`) |
| `unitId` | the census unit, when there is one |
| `propertyEntryId`, `buildingUnitId` | the card, or the card line, for a unit with no census row (S6) |
| `unitKey` | `unit:<unitId>`, else `line:<buildingUnitId>`, else `card:<propertyEntryId>`, else null for a person-level charge (FLAT, a fine with no property, a direct charge). Written by the planner, never by a person |
| `liableCitizenId` | who owes it. Never changes (D15) |
| `partNumerator`, `partDenominator` | the co-owner's part (D16); 1/1 when one person holds it |
| `amount`, `currency` | the part's amount, after the largest-remainder split |
| `line` | JSON: the snapshot of what the charge was raised on (type, area, levels, bracket, state, payer rule): today's assessment line, per charge |
| `billId` | the `citizen_payments` row that groups it: one bill per person, notice and period, as today |
| `status` | `OPEN`, `PAID`, `CANCELLED`, `WRITTEN_OFF`; the amount paid comes from the allocations |
| `penaltyOfChargeId` | on a `LATE_PENALTY`, the charge it is a penalty on (BF-40) |
| `cause`, `monthsCharged` | on a `SUPPLEMENTARY`, why it is one (S10) and how many months it charges |
| `raisedAt`, `raisedById` | `raisedById` null for the nightly run (actor SYSTEM) |

Unique keys:

- `(unitKey, feeTypeId, periodKey, liableCitizenId)` where `kind IN ('PERIODIC','SUPPLEMENTARY')` and the status is not
  `CANCELLED`: a person is charged for a unit once per fee type and period.
- The rule a unique key cannot say, kept by the planner under a per-unit advisory lock: **a unit's parts for a fee
  type and period add up to 1**, and once any part exists, nobody new is charged for that unit, fee type and period
  (D14). `fee_charges_unit_period_lock` is the lock key (`<schema>:unit-period:<unitKey>:<feeTypeId>:<periodKey>`).
- A person-level `PERIODIC` charge (FLAT): `(liableCitizenId, feeTypeId, periodKey)`.
- `(penaltyOfChargeId)` unique on `LATE_PENALTY`: one penalty charge per charge, updated as it grows.

**`payment_allocations`** (BF-10). `id`, `paymentTransactionId` (the receipt), `chargeId`, `amount` (in the charge's
currency), `reversalOfId` (a reversal is an opposing row, as on the ledger), `createdAt`. A charge's paid amount is the
sum of its live allocations. One receipt may allocate to many charges; a charge may be paid by several receipts.

**`violation_types`, `violation_fines`** (BF-40). A type: name, legal basis, default amount, revenue article, active.
A fine: its «FIN-» number (S4; a new book, `FINE`, in `DOCUMENT_PREFIX`), the citizen, the type, the reference («محضر ضبط» number or
decision number, required), the date, the amount, an optional property (`unitId` or `propertyEntryId`), the status
(`PENDING_APPROVAL`, `APPROVED`, `CANCELLED`), who recorded, approved or cancelled it and why. An approved fine raises
one `FINE` charge.

**`citizen_credits`** (S7; BF-74, D3-495; 0131). A credit on a person's file: the amount, the currency, why
(a correction or an appeal on a paid charge), the charge it came from and its amount before and after, and its uses
(`citizen_credit_uses`: APPLIED to a later charge, REFUNDED by a voucher). Both tables are written once. How a credit
is raised, used and paid out: §2.4.

### 2.2 How a FLAT charge lives beside unit charges

A FLAT notice with no type, place or payer filter charges people, not units: `unitKey` null, one charge per person and
period. A FLAT notice aimed at a type, a place or a payer (D5) charges **once per person who bears at least one unit
in scope**. The charge stays person-level (`unitKey` null), and its `line` lists the units that made the person liable.
Co-owners each pay once (the decision of 2026-10-08).

**Built (BF-21), for a type.** `flatBearing` (`charge-plan.ts`) is the one rule, used by the planner, by
`FeesService.flatCategoryCharge` and so by «فواتير تأثّرت بتصحيحات»: a holder bears a unit of the notice's categories
when it is not exempt or uninhabitable, its state is one the notice charges (`chargedUnitStates`), the payer table names
their card's role (`unitPayer`) and, as an owner, their part is above 0. An unproven vacancy under OCCUPANT is held
(`underReview`). A holder who bears none is charged nothing and counted by reason; before BF-21 the FLAT amount reached
the owner of a let shop as well as its tenant, and a holder with no unit of the type at all (finding 3c). A FLAT notice
with no category reads no holdings. The charge is person-level (`unitKey` null), its `line` `{ units }`.
**«من يدفع» under FLAT** (BF-77): the wizard asks it, and the stored scope keeps the states, wherever they decide something
(`feeStatesApply`): every rate-based basis, and a FLAT notice aimed at a kind, a type, a place or chosen units; a FLAT
notice to everyone has no unit to judge and stores none. The recurring run, the retry key and the warnings read the same rule,
so what the clerk previews is what the nightly run bills.

### 2.3 The bill

`citizen_payments` stays the bill a person is handed («INV-»), so receipts, the counter, Whish and the treasury keep
their rows. Its `amount` becomes the sum of its charges, its `paidAmount` the sum of their allocations, and its
`assessment` is replaced by the charges (BF-15 retires the JSON readers). The shared unit bill of 0099 (`citizenId`
null, `citizen_payment_debtors`) is retired with D5 of 2026-10-23 (D16): every co-owner has their own charge.

**Built (BF-12).** `FeeNoticesService.planNotice` reads the holders (`chargeHolders`), runs `planCharges` and groups
the charges by person (`billsFromCharges`, `fees/charge-bills.ts`): one bill per person, notice and period, its amount
the sum of its charges, none for a sum of 0. The bill's `assessment` is still written, rebuilt from the charges and the
planner's per-person counts (`assessmentOf`), so the readers of today's bill read what they did until BF-15. The preview
and the issue share `planNotice`; the issue and the recurring run write through one `writeCharges`: under one advisory
lock per fee type (or typeless notice) and period, `<schema>:charge-period:<feeTypeId|notice:id>:<periodKey>` — one key
for the whole town, not one per unit, which on a town-wide notice would fill Postgres's shared lock table — it reads
what is charged again, drops what another writer charged since, re-checks that every liable person is still an open
citizen file, writes the bills with `billSequence` one past the period's highest, then their `fee_charges`, then numbers
the bills. Cancelling a bill (`cancelBill`, «إلغاء الإشعار») cancels its open charges (`cancelChargesOfBills`). **Bills
from before 0129** have no charge rows: a period's such bills keep their holders out of that period (`legacyPeople`),
and the units on their lines and shared bills count as charged. No shared unit bill is written any more
(`sharedBills` is 0 on the preview and the issue); the old ones stay owed and are read and paid as before
(`shared-unit-bills.integration.spec.ts`).

**Built (BF-13): payments settle charges.** Every movement on a bill goes through `PaymentLedgerService.append`, behind
the bill's `FOR UPDATE`, and so does the allocation: money in is spread over the bill's open charges
(`allocateReceipt`, `fees/charge-allocation.ts`) in the order of S3, `allocationOrder` — every fee before every
penalty, then the oldest `periodKey`, then the first raised — each taking what is left of it, in cents
(`planAllocation`, pure). A remainder within the ledger's tolerance goes to the last charge paid; more is a bill whose
amount is not the sum of its charges, thrown, never written. A charge whose allocations cover it is PAID, and OPEN
again when a reversal takes them back. A reversal writes one opposing row per allocation of the receipt it undoes
(`reverseAllocations`, `reversalOfId`). The invariant: **a bill's allocations sum to its `paidAmount`**, on the
counter, a round, a bulk settlement, a confirmed claim and Whish alike, since all of them pass `append`. Cash with
change allocates the credit, never the notes. A bill with no charges (before 0129, a one-off charge, an «ARR-» bill, a
request's fee) gets none. **Who pays** (D15): `paidByCitizenId` on a citizen's own bill now names someone else who
paid it (an owner settling a tenant's charge for a «براءة ذمة»), an open citizen file that is not the bill's own
citizen (`PAYMENT_PAYER_IS_BILL_CITIZEN`, `CITIZEN_NOT_FOUND`) and not merged away; the charge stays the liable
person's. `SHARED_BILL_PAYER_ON_OWN_BILL` is retired, kept in the list. **«شطب» of one charge**
(`POST fees/charges/:chargeId/write-off`, `BILL_WRITE_OFF_ROLES`, `BillLifecycleService.writeOffCharge`): behind the
bill's lock and the bill's own refusals (`assertMayWriteOff`), an OPEN charge with something left on it
(`FEE_CHARGE_NOT_OPEN`, `BILL_WRITE_OFF_NOTHING_LEFT`, `FEE_CHARGE_NOT_FOUND`). When another charge on the bill still
owes, the bill's `amount` is lowered by what the charge owed and the charge is WRITTEN_OFF, with a Tier 1
`FEE_CHARGE_WRITTEN_OFF` row (the bill's amount before and after, the decision). The bill's own `writeOffAmount` is not
used: 0108's CHECK ties it to a WRITTEN_OFF bill (`paidAmount + writeOffAmount = amount`). When it is the last charge
owing, the bill's rest is written off as by «شطب» of the bill (`writeOffLockedBill`, the audit row naming
`viaChargeId`), and the bill's write-off now writes off its open charges with it. A receipt any of whose money paid a
charge written off since is not reversed (`PAYMENT_REVERSAL_CHARGE_WRITTEN_OFF`, `details.chargeId`). Suite:
`charge-allocation.integration.spec.ts`.

**Screens (BF-79).** On the cash page a manager (`BILL_WRITE_OFF_ROLES`) sees «شطب البند» on each open line still
owing while two or more are (`writableCharges`, `lib/charge-write-off.ts`); with one left, the bill's own «شطب» is the
action. It opens `WriteOffBillDialog` with the charge (`writeOffCharge`): the same decision fields, the line's place and
what it owes. Test: `lib/charge-write-off-dom.test.ts`. The counter's «دفعها شخص آخر» was built twice, here and in
#366 (BF-14, D15); the product owner kept #366's (2026-12-06), so this branch carries none.

**Built (BF-14, part 1): what a parcel owes, from its charges.** «المستحق على عقار» (`ParcelDuesService.dues`, which
«براءة ذمة» asks before it approves) finds an open bill by its lines **or by a charge on the parcel**: a unit charge's
own `line.propertyNumber`, or one of a person-level charge's `line.units`. A bill with charges is then read by them
(`parcelChargesOf`, `fees/parcel-dues.ts`, pure): the parcel's part is what its OPEN charges standing on it still owe
(amount less allocations), to the cent, each named in the answer's new `charges` (`ParcelDuesCharge`: the charge, its
kind and period, the unit's code, whether it is person-level, what it owes). A late penalty stands where its charge
does, paid or not; a person-level charge (a FLAT fee) whose units include the parcel counts in full, since it is not the
parcel's in any smaller part; a charge with no line (a fine not tied to a unit) stands nowhere. A parcel whose charges
are paid owes nothing on the bill, whatever its other charges owe, and the bill is not listed there nor among the
holders' «unlinked» bills. A bill without charges (before 0129, «ARR-», a request's fee) is still split by its lines
(`parcelShareOf`), so a `TIERED_AREA` bill from before 0129 is still split by unit count. **«دمج ملفين» moves the charges
with their bills** (`fee_charges.liableCitizenId`; D15's "never changes" is about a sale or a new holder, and here the two
files are one person): the charges on every bill that moves, and the undo puts them back (the footprint's `charges`). A
bill holding a live charge the kept file already holds — the same unit (or, person-level, the same person), fee type and
period, the keys of 0129's four unique indexes — stays on the absorbed file with its charges, as a bill colliding on
notice and period does (`billsLeftBehind`, named in the preview for the accountant), and `assertAbsorbedEmpty` refuses a
merge that would leave any other charge there. Suites: `parcel-dues.spec.ts`, `parcel-dues.integration.spec.ts`,
`citizen-merge.integration.spec.ts`.

**Built (BF-14, part 2): a bill's charges in every bill view, and a previous holder's debts.** Every reader of one
person's bills carries the bill's charges (`charges`, `BillChargeLine`: the charge, its kind, status and period, its unit
and parcel or a person-level charge's `units`, its part, the charge it penalises, and `amount`, `paid` and `owed`, from
its allocations): the citizen file's bills (`CitizenProfileService`), the portal's list (`FeesService.listForCitizen`)
and the staff bill page (`getPaymentById`); the paged registers carry none. One select and one reader,
`BILL_CHARGES_SELECT` / `billChargeLines` (`fees/bill-charges.ts`); a penalty with no unit of its own takes its
charge's. A bill with no charges reads `[]`. **«ديون على الوحدة من مالك سابق»** (§3.1): the citizen file's
`priorHolderDebts` (`PriorHolderDebt`) lists, for every census unit the citizen owns today (a current OWNER spell), the
OPEN charges on it still owing, whose liable person holds no current spell there — a seller whose buyer skipped the
clearance, a tenant who left owing. A co-owner or a tenant still on the unit is not a previous holder and is not listed;
a penalty stands on its charge's unit; a charge keyed on a card or a line (no census unit, S6) cannot be placed on one
and is not listed. They are never added to the reader's own `fees`: the charge stays the previous holder's (D15).
Staff read who owes each (`liable`, with `citizenDisplayName`); the portal's «ملفّي» gets `liable: null` (O2). **A
refused «براءة ذمة»** (`REQUEST_CLEARANCE_DUES_OUTSTANDING`) now carries `details.bills` (`clearanceBlockers`,
`fees/parcel-dues.ts`): each bill owing on the parcel, whose it is, its part there and its charges, for the clerk; the
approval route is staff only. Suites: `bill-charges.integration.spec.ts`, `parcel-dues.spec.ts`,
`citizen-requests.integration.spec.ts`.

**Built (BF-14, part 3): the screens.** A bill's charges are drawn by one component, `BillChargeLines`
(`apps/frontend/components/bill-charge-lines.tsx`): a row a charge — a chip for any kind but the period's own fee (a
fine or a late penalty in the destructive tone), the unit and رقم العقار or a person-level charge's units, the period,
the holder's part when shared, the amount, and what a part payment left or the status once it is not owed. It draws
nothing for a bill with no charges, so it is mounted on every bill: the citizen file's bills, the cash page, the settle
page's summary, the portal's «مدفوعاتي» and «ملفّي». «ديون على الوحدة من مالك سابق» is `PriorHolderDebtList`
(`components/prior-holder-debts.tsx`): on the citizen file's fees section with who owes each and, for the money roles
(the file's `canManage`), a link to that person's bill (its cash page for a cash-counter role, else the settle page); on «ملفّي» with no name and no link (O2). Neither screen offers to pay
another person's debt: the third-party payer (BF-13) has its route, and its form is #366's (BF-14), so the copy says
a debt is paid on its holder's bill. «المستحق على عقار» lists each bill's charges (`ParcelDuesBill.charges`; a person-level one says it is counted whole on the
parcel, `parcelDues.personLevel`). The approval dialog of a request reads a refused clearance's `details.bills`
(`clearanceBlockersOf`, `apps/frontend/lib/clearance-blockers.ts`) and lists each bill — whose, its part on the parcel,
its charges — under the statement. Labels: `feeChargeKind` and `feeChargeStatus` in the shared `labels.ts`. Test:
`apps/frontend/lib/bill-charges-screens.test.ts`. Not drawn yet: the registers (`listAllPayments`, the fees register)
carry no charges, and the printed receipt did not list them (part 4 does).

**Built (BF-14, part 4): every reader agrees, and the receipt lists the charges.** One integration suite holds the
readers of what is owed to the charges, `fees/scenarios/owed-invariant.integration.spec.ts`: on one town carrying a
TIERED notice, a PER_AREA notice borne by owners, a FLAT notice on shops borne by occupants, a part payment, «شطب» of
one charge, a cancelled bill and a bill from before 0129 (no charges, part-paid), it computes the truth from the
charges and their allocations — a bill owes the open part of its charges, a bill with no charges owes its rest — and
checks each reader against it: every bill's amount, `paidAmount` and allocations (§2.3's invariant); the citizen's
`outstandingTotal` on the profile, `listForCitizen`'s remaining and each bill's charge lines; the town's
`summary().unpaidTotal` and the dashboard's `outstandingTotal`, with billed = collected + outstanding; and «المستحق على
عقار» for every parcel the town holds, a unit's TIERED charge on its own parcel. Nothing in those readers needed to
change: they read the bill's `amount` and `paidAmount`, which the charges keep in step. It fails for the right reason
(a parcel reader that ignores a charge's allocations reports 2,500,000 where 1,500,000 is owed). The «ARR-» and request
bills carry no charges and are read as person-level bills by their rest, as the suite's pre-0129 bill is. The printed
receipt's «تفصيل الفاتورة» (`ReceiptChargeLines` in `apps/frontend/components/admin/payment-receipt.tsx`, its rows from
`apps/frontend/lib/receipt-charge-rows.ts`) lists the bill's charges in Arabic whatever the screen's language, as the
rest of the receipt is: the drawn receipt in its financial section, the scanned booklet under the scan (outside the
frame its overlays are placed in); nothing for a bill with no charges. Test: `apps/frontend/lib/receipt-charges.test.ts`.
**A previous holder's debt, paid by the owner (BF-14, D15).** The debt stays the previous holder's and its bill stays on his file; the owner who holds the unit today pays it from his own file: a row of «ديون على الوحدة من مالك سابق» opens the debtor's cash page (the counter settle page for a collector) with `?payer=<owner id>` (`priorDebtPayHref`, `lib/third-party-payer.ts`). The page names both, the debtor and the payer, waits for the payer's file, sends `paidByCitizenId` (the ledger's third-party payer: `assertThirdPartyPayer`, nothing new on the server) and the receipt prints the money as received from the payer «عن ذمة» the debtor, with the payer's phone (`receiptPayerLines`); the receipts under the bill already name who paid (`paidByName`). A `?payer=` that is the bill's own citizen, or not an id, is ignored. The receipt of a payment reprinted later from the receipts list is the debtor's, as before.

**Old debts, requests and direct charges as charges (BF-14, item 8).** Every bill raised after this carries one `DIRECT` charge (`fees/direct-charge.ts`, `writeDirectCharges`): an «ARR-» bill (`raiseArrearsBills`, the year as its `periodKey`, its رقم العقار on the line), a municipal request's fee and «تكليف مباشر» (`raiseOneOffBill`, `periodKey` `ONCE`; a request names its card's رقم العقار where it has one). No new kind and no migration: the charge's `line` says where it came from (`source` `ARREARS` / `REQUEST` / `DIRECT`, `reference` the arrears line's id or the request's number) and the property as `units`, so «المستحق على عقار» reads the debt by its charge, a payment allocates to it, and a «شطب», a cancel and «دمج ملفين» treat it as any charge. The `DIRECT` kind has no unique key (0129's keys are for PERIODIC and SUPPLEMENTARY). **No backfill:** a bill raised before this has no charge and is read by its `assessment` and lines, as before (production holds none, the ticket's note).

**The registers and the corrections list (BF-14, the rest).** `listAllPayments` loads each page bill's charges (`BILL_CHARGES_SELECT`, only the page's) and answers `charges: billChargeLines(row)`; the fees register and «سجل العمليات» open a row onto them (`BillChargesToggle`, `renderBillCharges`, `components/admin/fees/bill-charges-row.tsx`), a bill with none (before 0129, «ARR-», a request's fee) offering nothing to open. «فواتير تأثّرت بتصحيحات» (`CorrectionBillsService`) now lists **a TIERED_AREA bill that has charges** and **a paid bill**: the TIERED bill's figure is the notice planned again for its period (`tieredFigures`: `planNotice` with nothing yet charged, once per notice and period, the same scope, places and bracket table the run reads), so a shared unit no longer needs a shared bill to be priced; a person the plan refuses is unassessable, one it no longer reaches is billed for nothing today, and the bill's breakdown is the one the issue rebuilt from its charges, so the lines' difference reads as for any other basis. Left out as before: a TIERED bill from before 0129 (no charges) and one whose person also has a supplementary charge for the same notice and period (the plan covers both bills, so neither alone compares with it). A paid bill is **listed with the difference and nothing more**: the card says so (`paidNote`), and paying the citizen back is a credit (§2.4: «تخفيض البند» on the charge, offered on the card to the manager); a cancelled or written-off bill is still not listed.

### 2.4 Credits on the file (S7, BF-74)

Decided by the product owner on 2026-12-06: a paid charge that is lowered **moves the overpayment off the bill**,
and lowering is the manager's, reached from «فواتير تأثّرت بتصحيحات».

**«تخفيض البند»** (`POST fees/charges/:chargeId/lower`, `CHARGE_LOWER_ROLES`, the manager; `lowerChargeSchema`: the new
amount, below the charge's, and a reason of at least `ADJUSTMENT_REASON_MIN`). `CitizenCreditsService.lowerCharge`, under
the person's credit lock and the bill's row lock: on an OPEN or PAID charge of a bill that is UNPAID, OVERDUE or PAID
(`FEE_CHARGE_LOWER_NOT_ALLOWED` otherwise, and on a shared bill, which has no one person to hold a credit), the charge
takes its new amount; the bill's `amount` drops by the difference; what the charge had been paid above its new amount
(`excess`) comes off the bill's `paidAmount` and becomes a `citizen_credits` row, with one **negative allocation tied to
the credit** (`payment_allocations.creditId`) so the bill's allocations still sum to its `paidAmount` (BF-13). A bill
the rest now covers turns PAID. The money stays in the safe: no receipt, no treasury entry. Tier 1
`FEE_CHARGE_LOWERED` on the charge, with the figures before and after and the credit.

| A charge of 600,000 on a bill of 1,000,000 | paid | lowered to | the bill | the credit |
|---|---|---|---|---|
| paid in full | 1,000,000 | 450,000 | 850,000, paid 850,000, PAID | 150,000 |
| part paid, the charge 50,000 of 100,000 | 350,000 | 20,000 | 320,000, paid 320,000, PAID | 30,000 |
| unpaid | 0 | 100,000 | 500,000, paid 0, UNPAID | none |

**«استعمال الرصيد الدائن»** (`POST fees/payments/:id/apply-credit`, `FEE_SETTLE_ROLES`;
`applyCreditSchema`: an optional cap and a required retry key). The bill's own citizen's open credits in its currency,
oldest first, pay its open charges in the order a receipt would (`planAllocation`); each credit × charge pair
(`pairCredits`, `citizen-credit.plan.ts`) is one APPLIED use and the allocation it writes (`creditUseId`). The bill's
`paidAmount` rises by the total; no receipt is written. The retry key sits on the act's first use, and every use of one
act carries one instant, so a retry is answered from the act (`replayed`); the key on another bill or by another clerk
is `CREDIT_REQUEST_REUSED`. `CREDIT_NONE_OPEN`, `CREDIT_BILL_NOT_PAYABLE` (nothing owed, a claim under review, a shared
bill). Tier 1 `CITIZEN_CREDIT_APPLIED` on the bill.

**«صرف رصيد دائن»** (`POST fees/credits/:creditId/refund`, `CREDIT_REFUND_ROLES`, the manager; `refundCreditSchema`).
`ExpensesService.recordCreditRefund` writes a «PV-» voucher under `CREDIT_REFUNDS` «ردّ رصيد دائن» (0131), a reserved
category the expense form refuses (`EXPENSE_CATEGORY_RESERVED`), from a wallet in the credit's currency
(`CREDIT_REFUND_CURRENCY_MISMATCH`), the payee the person's name; a REFUNDED use names the voucher, in the same
transaction. Above the balance is `CREDIT_REFUND_ABOVE_BALANCE` (`params.balance`). Cancelling the voucher writes each
of its uses' opposing row (`reversalOfId`), so the credit is the person's again. Tier 1 `CITIZEN_CREDIT_REFUNDED`.

**Reads.** `GET fees/citizens/:citizenId/credits` (`FEE_READ_ROLES`): each credit with its balance and uses, and the open
balance per currency (`CitizenCreditBalance`). The portal's view leaves out who lowered the charge (`list(…, 'CITIZEN')`).
A credit never blocks «براءة ذمة».

**Guards.** A receipt that paid a charge lowered into a credit since cannot be reversed
(`PAYMENT_REVERSAL_CHARGE_CREDITED`). Locks, every path: the person's credit lock
(`<schema>:citizen-credit:<citizenId>`, `lockCitizenCredits`), then the bill's row or the voucher's own order; a path
that read the owner before its lock reads it again under it (`BILL_MOVED` for a bill, `CREDIT_MOVED` for a refund).

**«دمج ملفين» carries the credits (BF-83, the product owner's choice of 2026-12-08).** Every credit on the absorbed
file, open, part-used or spent, moves to the kept file with its uses and the allocations they wrote, which name the
credit and not the person; the undo moves them back. Migration 0133 lets a credit's `citizenId` change alone
(`reject_credit_change_but_owner`); every other column, a DELETE and every write to a use stay refused. The merge and
its undo take both people's credit locks, in id order, before the old-debts lock and the users' rows, so nothing is
spent from either file while the credits move. The preview says what moves (`creditsCarried`: per currency, how many
credits and what is left of them to use), and a file's version counts its credits and their uses: a credit raised
between the preview and the confirm makes the preview stale, and one raised, used or paid out on either file after the
merge refuses the undo (`UNMERGE_CHANGED_SINCE`). The footprint records the credits it moved (`credits`) and the audit
row how many.

**The screens (BF-74 part 2).**
- **«تخفيض البند»** on «فواتير تأثّرت بتصحيحات», for `CHARGE_LOWER_ROLES` alone, on any listed bill not under a
  claim (`LowerChargeDialog`, `components/admin/fees/credits/`). The bill is read fresh for its charges; the manager
  picks an OPEN or PAID one, types the new amount and the reason, and the dialog says what the bill becomes and what
  moves into a credit (the charge's `paid` above the new amount), the server's own arithmetic.
- **At the counter**, the cash page and the settle page offer the bill's own citizen's credit in its currency before
  any money is counted (`ApplyCreditOffer`): not on a shared unit bill, a bill under a claim, or one with nothing
  left. A retry key per bill (`credit:apply:<billId>`, `lib/request-id.ts`). The cash form then judges what is typed
  against what is left (it refuses more than the bill owes); the settle page fills the amount again from it.
- **In «تسديد الفواتير المحددة»** (`BulkCreditOffer`): the credit is used on the ticked bills in the order the
  settlement pays them, one bill and one key at a time, until spent; then the list is read again, so a bill the credit
  paid drops out of the selection and the rest take their new figures (`reconcileSelection`). A refusal part way
  stops there; what was used stays used.
- **On the file**, under the bills: «رصيد دائن», each credit with where it came from, what is left and what became of
  it (`CitizenCreditsSection`, `components/credit-list.tsx`), with «صرف رصيد دائن» per credit for
  `CREDIT_REFUND_ROLES` (`RefundCreditDialog`: a wallet in the credit's currency, the amount up to the balance, a key
  per credit, `credit:refund:<creditId>`). Nothing is drawn for a person who never had a credit.
- **On the portal**, «رصيدك الدائن» (`GET fees/credits/mine`, `@SelfService`, refuses a staff token; `MyCredits`):
  the same list without who lowered the charge, its own read so a failure never takes the file down.
- **On «المستحق على عقار»**, `ParcelDues.openCredits`: the open credits of the people whose bills are listed
  (`openCreditBalances`, `citizen-credit-balance.ts`, one query for all of them), shown apart and never taken off
  `total`; a credit never blocks «براءة ذمة».

## 3. The rules, with worked examples

Every example is a case in the scenario harness when its ticket lands. Rates: a PER_UNIT annual fee of 100,000 ل.ل
unless said otherwise.

### 3.1 Once per period, to whoever holds the unit when it falls (D14)

The period falls on the day it is billed: the first issue, or the night the recurring run first bills it. The holder
on that day is charged; nobody else is, that period.

- **A sale with the period paid.** Flat 3 is charged for 2027 to its owner Samir on 1 February and paid. He sells to
  Nadim in May. Nadim owes nothing for 2027; his first charge is 2028.
- **A sale with the period unpaid.** The same, unpaid. The charge stays Samir's (`liableCitizenId`), on flat 3. When
  Samir asks for «براءة ذمة» on flat 3 it is refused until the charge is paid (D15). Nadim is not charged for 2027.
- **A buyer who skipped the clearance.** The sale went through without «براءة ذمة». When Nadim registers flat 3, his
  file shows «ديون على الوحدة من مالك سابق»: Samir's 2027 charge, still Samir's. Whoever pays it is recorded as the
  payer (`payment_transactions.paidByCitizenId`); the charge never moves to Nadim.
- **A tenant who left owing.** Hala rents flat 5 and is charged its 2027 occupancy fee on 1 February. She leaves in
  June without paying. The charge stays Hala's and stays on flat 5: the owner's clearance on flat 5 is refused until
  it is paid (D15). The next tenant owes nothing for 2027.

### 3.2 Co-owners: parts under every basis (D16)

The parts come from `ownerShareOf` (`owner-share.ts`): equal by default, by أسهم over their sum, or the responsible
owner alone. **Rounded by largest remainder**: each part is floored to the pound, and the pounds left over go one by
one to the largest remainders (ties by the owner's id), so the parts add up to the whole.

| Unit and fee | Equal | أسهم 1800 / 600 | Responsible owner A |
|---|---|---|---|
| PER_UNIT 100,000, three owners | 33,334 / 33,333 / 33,333 | — | 100,000 / 0 / 0 |
| PER_UNIT 100,000, two owners | 50,000 / 50,000 | 75,000 / 25,000 | 100,000 / 0 |
| PER_AREA 1,000/m², 100 m², two owners | 50,000 / 50,000 | 75,000 / 25,000 | 100,000 / 0 |
| TIERED, bracket 1,500,000, two owners | 750,000 / 750,000 | 1,125,000 / 375,000 | 1,500,000 / 0 |
| FLAT 50,000 aimed at the type, two owners | 50,000 each (D5: each co-owner once) | 50,000 each | 50,000 each |

Since BF-12 the issue and the run charge these figures: the three equal owners pay 33,334 / 33,333 / 33,333 (they
paid 33,330 each, 99,990 in all, finding 14), and a tiered co-owned unit is a part on each owner's own bill (it was one
shared bill, D5 of 2026-10-23). The harness's two `it.failing` cases are ordinary cases now.

**The planner (BF-11, built).** `planCharges` (`fees/charge-plan.ts`, pure) takes the holdings of everyone a notice
reaches, the notice and the unit keys already charged for its fee type and period (`alreadyCharged`), and gives one
charge per unit and liable person: `unitKey` (S6: `unit:`, `line:`, `card:`), the part, its amount, the unit's whole
amount and the line. A unit is priced once and its parts split by largest remainder, ties to the smaller citizen id; a
unit whose parts in one run come to more than the whole (two people each its full payer), or whose copies disagree on the
amount, is held and counted (`conflicting`), never charged twice. A refused person (the same five codes as today) gets
no charge, and the others' parts of a unit they share are not enlarged to cover theirs. Its differences from
`assessCitizen`, each a decision: parts under TIERED_AREA (D16), the sum to the pound (finding 14), one charge for one
flat on two cards (finding 7), `alreadyCharged` (D6, D14), and each unit's amount rounded on its own rather than the
person's total (under a pound per unit). `charge-plan.spec.ts` holds the totals `assessCitizen` gives where its rule is
kept, and 200 random households.

### 3.3 A duplex, a house, land, a tent, an unsurveyed building

- **A duplex** (D28): one unit, two levels. Under PER_UNIT it counts the level factor (`levelFactors`, 1.8 by
  default): 180,000. Under PER_AREA its whole area. Under TIERED the bracket of its own scale (levels 2).
- **A house** with its census unit: priced from the census unit (finding 9 is fixed by reading the unit's area and
  type), one roof per storey under PER_UNIT. A house with no census structure: priced from its card, keyed by the
  card (S6).
- **Land**: keyed by its card (S6). Charged only by a notice whose property kinds include land; the payer table ticks
  built property by default (D3). Land is never a «unit» of a PER_UNIT notice on built property (finding 12).
- **A tent**: as land, keyed by its card, charged only when tents are ticked.
- **An unsurveyed building** (a «مبنى» card on a building whose units nobody has counted): unassessable
  (`UNSURVEYED`), listed in «تعذّر احتساب رسمهم», never guessed. When the census counts its units, the next run charges
  them; within a period already billed, a supplementary charge (§3.5).

### 3.4 Exempt, uninhabitable, vacant

- **Exempt** (`isFeeExemptOn`, 0104): judged on the first day of the period. No charge; counted in the preview.
- **Uninhabitable** (a current «غير صالحة للسكن» reading): no charge of any fee, owner-borne included (the decision
  of 2026-10-07).
- **Vacant** (D8, BF-2A, built): relief only with a «تأكيد الشغور» observed in the billing day's calendar year, on
  Beirut's calendar (`unprovenVacancy`, `vacancyProvenFor` in shared `unit-status-rule.ts`). It lapses on 31 December,
  so the next year's period finds the flat unproven until an officer confirms it again.
  - **A report proves nothing** (D-5, the user's decision of 2026-12-10; read in FX-23): a vacancy written by a role
    outside `VACANCY_CONFIRM_ROLES` stands with `awaitingConfirmation`. The flat reads «شاغرة», and its relief is held in
    any year, listed in «شغور بحاجة إلى تأكيد» with its reporter and date, until SUPER_ADMIN, ADMINISTRATIVE_OFFICER
    or COLLECTOR confirms it.
  - **Who writes a report** (D8c, FX-24): every vacancy write asks `confirmsVacancy(actor.role)`, so a field inspector
    reports on every path (the visit, the matrix, a tenancy or ownership ending, an owner's statement, the sync) and a
    confirming role confirms. A confirmer's «تأكيد الشغور» on a report confirms it in place (`UNIT_VACANCY_APPROVED`;
    basis and notes may change, `observedAt` stays the reporter's) and only then closes the unit's «شاغرة قيد التحقق»
    cases; an inspector's second report is refused `UNIT_VACANCY_ALREADY_REPORTED`. The screens say the same (FX-25):
    an inspector's action is «الإبلاغ عن شغور», a standing report reads «شاغرة — بانتظار تأكيد البلدية» with its reporter
    in the matrix, the cases drawer and «شغور بحاجة إلى تأكيد», and a confirming role's «تأكيد الشغور» opens the report's
    basis and notes with its day shown, not asked (`VACANCY_CONFIRMER_ROLES` in `lib/staff-roles.ts`).
  - **«قيد الإنجاز» needs the same proof** (the user's decision of 2026-12-03): an owner's own answer is the same
    loophole for both states.
  - **A holding no census unit backs** (a house, a shop known only from its card) that states «شاغرة» can carry no
    confirmation, which sits on a census unit, so it is always unproven (the user's decision of 2026-12-03). It is
    released when the census surveys it and an officer confirms it.
  - **Held, not let off — only where the notice would let it off.** Under an occupancy fee whose states leave the empty
    ones out, an unproven flat is held for review and counted (`reliefUnproven` on the billable unit, `assessCitizen`);
    a notice that charges empty flats gives no relief, so nothing is held there. An owner-borne fee follows the deed and
    holds nothing, as before.
  - **Renewal.** Confirming a flat again in a later year ends last year's confirmation `RENEWED` (migration 0126) and
    writes this year's, carrying what the first one replaced, so an undo still restores the flat's state before any of
    them; within the same year a second confirmation is still refused. The matrix and the drawer offer «تجديد تأكيد
    الشغور» on a lapsed one, and the vacancy panel says the fee is held until it is renewed.
  - **Where it is seen.** «قوائم العمل الميداني» › «شغور بحاجة إلى تأكيد» (`GET buildings/vacancies-to-confirm`,
    lapsed ones first) lists the flats, and «ملاحظات الجودة» counts them per building and year
    (`VACANCIES_TO_CONFIRM`), both from one SQL scope (`unconfirmedVacancyScope`) so they and the bill name the same
    flats. The worklist reads the unit's own answer; a flat with none whose owner's card says «شاغرة» is held by billing
    and joins the list once «مراجعة حالة الوحدات» writes the card's answer onto it.
  - **On production** (counted 2026-12-03 through `prod_ro`, the worklist's own rule; `tenant_albazourieh`, the one
    municipality the read-only views cover): 569 census flats claim the relief. 315 hold a confirmation, every one made
    in 2026; 153 «شاغرة» and 101 «قيد الإنجاز» have none. So a run judged in 2026 holds **254** flats, and one judged in
    2027 holds **all 569** until they are confirmed again — the 315 confirmations lapse on 31 December 2026, and renewing
    them is the field round the worklist exists for, before the first 2027 run. No card without a census unit states
    either («شاغرة» or «قيد الإنجاز»: 0 cards, 0 lines), so D8b changes nothing there today. Re-count before the release
    (BF-71).

### 3.5 The supplementary charge (D7, S10)

A unit first billable after its period was assessed gets a `SUPPLEMENTARY` charge the next night if nobody has been charged
for it that period. A known mid-period start also draws a supplementary charge when the run first assesses the period.

- **Occupied before the period began, found or released late** (surveyed in June, released from review in May):
  the **whole period**.
- **A flat read habitable again** (BF-84, decided 2026-12-07): it was exempt on the period's first day by a reading of
  «غير صالحة للسكن», and a later visit reads it habitable. Charged the **months left** from that visit, the month of the
  visit counted whole, as for occupancy that begins then (art. 11), not the whole period and not nothing. If its
  occupancy also began in the period, the later of the two starts the charge. It is a supplementary charge with the
  cause `BEGAN_IN_PERIOD` (no new cause: a migration would add nothing a reader needs). An unlivable flat still unlivable
  is charged nothing. `habitableAgainSince` (`buildings/habitability.ts`) answers it: the reading in force when the first
  day closed, and the one in force now.
- **Occupancy began during the period** (a new building first occupied in September, a first tenant): the **months
  left**, the month it began counted whole (art. 11): an annual fee of 120,000 for occupancy from 10 September is
  4 months = 40,000.

The cause comes from the unit's history (the census `fromDate` of the first live spell, the building's creation,
the hold's release), and the clerk can correct it on the preview of the next run (BF-12).

**Built (BF-12), in part.** The recurring run assesses a notice's first period too. Once the period has bills or an assessment
completed on an earlier day, new bills are supplementary. Migration 0136 records `billing_run_entries.firstAssessedOn` even
when the assessment produced no invoices. Later attempts update the outcome and preserve the earliest assessment date.

`supplementaryCauses` determines proration from the unit's history on every recurring write. A current occupancy that began
mid-period on an already-known unit or a mid-period return to habitability gives `BEGAN_IN_PERIOD`. The charge takes the
months left, counting the start month whole. Other units still bill for the full period. When a person's bill combines a
mid-period start and a full-period charge, the amounts follow each unit and the bill shares the supplementary due date.
A released hold has no separate cause yet, and the recurring run has no clerk preview.

**Its due date (BF-76).** A supplementary bill is due the day it is raised plus the period's own grace, never before
the period's due date (§9).

### 3.6 Once per fee type per period, across notices (D6, S5)

A fee type has one frequency. Before charging a unit, the planner looks for any live charge of that unit, fee type and
period, from any notice. **The first notice wins.** A town-wide «رسم النظافة» issued on 1 February charges the schools;
a «رسم النظافة» notice on «مدرسة» issued on 15 February finds them charged and charges nothing for them, and its preview
says how many units it found already charged. To give schools their own rate, the clerk issues the schools' notice
first.

**Built (BF-29).** A notice names its type (`fee_notices.feeTypeId`; `feeTypeId` on the create and preview schemas).
The issue and the preview refuse a type that does not exist (`FEE_TYPE_NOT_FOUND`), is switched off
(`FEE_TYPE_INACTIVE`) or recurs otherwise than the notice (`FEE_TYPE_FREQUENCY_MISMATCH`). `chargedInPeriod` reads the
units and people charged for the type and period by any notice (a cancelled charge of this notice too, D8: a period's
bill stands); a typeless notice reads only its own. The preview counts them (`notCharged.alreadyChargedUnits`) and names
the other notices (`chargedElsewhere`); an issue that finds everything charged refuses with `FEE_NOTHING_TO_CHARGE`
(`params.alreadyCharged`). The duplicate-notice check matches on the type when both notices have one. The wizard asks
«نوع الرسم» first: picking one sets the frequency (which the form then fixes), the bearer and basis it suggests, and the
name on the bill while none was typed. **Bills from before 0129 of another notice of the type** (BF-78) count too,
until BF-15 retires them: a cancelled one does not; a FLAT one charged its holder; any other, the census units its
lines (`unitId`, TIERED only, D8) and a shared unit bill name, listed in `chargedElsewhere`; one that names no unit
leaves its holder charged nothing more of the type that period, as the notice's own legacy bills do. Harness case:
«a bill from before 0129 of another notice of the same type…» in `billing-scenarios.integration.spec.ts`. **The fees by
type** (BF-78): `GET fee-types/revenue` (`FeeTypesService.revenue`, `FEE_READ_ROLES`, `FeeTypeRevenue`) sums every
charge that is not cancelled by its type — charged, collected (allocations), written off, owed, with charged =
collected + written off + owed — the typeless last, then the bills with no charge by their own columns; together they
are the dashboard's figures (billed = charged − written off), held by `owed-invariant.integration.spec.ts`. The fee
screen shows it folded under its headline as «الرسوم حسب النوع» (`components/admin/fees/fee-type-revenue.tsx`, rows
from `apps/frontend/lib/fee-type-revenue.ts`).

### 3.7 A second filing (S8, BF-62)

S8 decided that every open card of every filing of the person is billed. The whole system reads a person's file as
their newest filing — billing (`holdingsOf`), the citizen file, the edit form, and the census sync, which on the next
edit ends every spell the newest filing does not claim (`endUnclaimed`) — so billing alone reading the older filings
would charge cards nobody can see or end, and the next edit would end their spells anyway. **So the cards are carried
forward** (the user's decision of 2026-12-03; **built**, BF-62): when a filing is attached to an existing file, the earlier filing's open
cards move onto it, as «دمج ملفين» moves a merged file's (`citizen-merge.plan.ts`): a flat restated on both keeps one
copy and the other ends «سُجِّل خطأً», an owner on one and a tenant on the other refuses, and the «غير مؤكَّد» flags
follow their cards. Files that already hold two filings get a one-off repair the user runs on production (a guarded
dry run first).

How it is built: `PrismaRegistrationRepository.submit` runs the filing's `onAttached` hook inside its own transaction,
after the cards are written, and `CarryForwardService` plans with `planCarryForward` (`citizens/carry-forward.plan.ts`),
which is `planMerge` with the earlier filings as the absorbed side. A refusal is `FILING_EARLIER_CARDS_CONFLICT` (409,
`reason` `ROLE`, `LINK` or `TOO_MANY`, the flat named) and nothing of the filing is written; the person's row and the
census spells are not touched. One Tier 1 row, `CARDS_CARRIED_FORWARD` on the person, ids and counts only. A restated
flat keeps the **new** filing's copy, as the merge keeps the newest file's; the earlier copy's officer loses its pay
credit for that flat (`filedById` of the ended row). Whether the earlier officer should keep it is a question in
[open-decisions.md §32](open-decisions.md#32-billing-unit-charges-إصدار-مطالبة-and-غرامة-decided-2026-12-01-and-2026-12-03).

**On production** (counted 2026-12-03 through `prod_ro`, `tenant_albazourieh`): of 1,693 files with a filing, 4 have
two or more, and only **2 files keep open cards on an older filing — 2 cards in all**. One of the two is restated on the
newest filing (the same kind and رقم العقار: a copy to end «سُجِّل خطأً»), the other is to move; no flat is held in one
role on one filing and another on the other. The repair is two cards, done by the guarded hand-written procedure of a
data repair rather than a script; the attach-time carry-forward is what keeps it from recurring.

## 4. The payer table (BF-20)

One rule, shared by the preview, the issue, the run and the screens: for each unit state, who pays. «الشاغل» is the
person with a live TENANT or FREE_OCCUPANT spell, else the owner who occupies it.

| State | الشاغل الفعلي (default for an occupancy fee) | المالك (default for an owner-borne fee) | المستأجرون فقط | الشاغلون بتسامح فقط | الوحدات الشاغرة |
|---|---|---|---|---|---|
| OWNER_OCCUPIED | the owner(s), in parts | the owner(s), in parts | — | — | — |
| RENTED | the tenant | the owner(s) | the tenant | — | — |
| FREE_OCCUPIED | the free occupant | the owner(s) | — | the free occupant | — |
| SEASONAL | the owner(s) | the owner(s) | — | — | — |
| VACANT (with «تأكيد الشغور») | — | the owner(s) | — | — | the owner(s) |
| UNDER_CONSTRUCTION | — | the owner(s) | — | — | the owner(s) |

«—» is not charged. The clerk may change any cell; a change from the preset's own column is a warning confirmed on the
review, as `FEE_SCOPE_WARNING` is today.

**Built (BF-20).** The table is shared-schemas' (`fee.schema.ts`): `unitPayer(state, bearer)` is a cell when the state
is charged, `payerOf(state, scope)` adds «—» (`nobody`) for a state the notice leaves out, `payerRoleOfCard` is the role
a card gives its holder, and `FEE_PAYER_PRESETS` / `payerPresetOf` are the five presets. The server's `bearsFee` is
`unitPayer(feeUnitState(unit), bearer) === payerRoleOfCard(card)`, which `fee-payer.test.ts` holds to the rule it
replaced for every bearer, card and state. Each preset is the same `(bearer, unitStates)` pair the earlier controls
stored, so a notice issued through one is stored as before (`presetPatch` on the frontend). On «إصدار رسم جديد» one
«من يدفع» choice replaces the bearer cards and «الوحدات المشمولة»; the scope step's six boxes stay as the custom choice,
each naming its payer from the table. A preset's deliberate «حالة مستبعدة» warning is worded as the preset, with the
same code to confirm. The table moving to «على من» with the rest of the form is BF-32's.

**Two occupants in one flat (BF-60, built).** Two current مستأجر spells, or a مستأجر and a شاغل بتسامح, are a review
conflict (`SEVERAL_OCCUPANTS` in `settleUnitStatus`), not two full charges: the flat is held under an occupancy fee and
counted, its «تعارض في حالة الوحدة» case asks a person to end the spell that is not the occupancy, and «ملاحظات الجودة»
lists it with the other held flats. **A household of two files — a couple, or flatmates sharing the rent — is one
occupancy**: a flat has one occupant-fee bearer, and the rule does not choose whose file it is.

## 5. The contracts

### 5.1 Scope v2 (BF-24, BF-25, BF-26)

**The bracket table names types too (D17 of the fee spec, 2026-12-09).** A `TIERED_AREA` notice's brackets may carry `unitTypeIds` beside `unitTypes`; the planner (`planCharges`) and `assessCitizen` read the notice's `unitTypes` map (`indexTypeTargets`) into `matchBracket`, so the unit's own type wins and a miss is `NO_BRACKET` once a type has a table of its own. «خارج الجدول» in the preview lists the units by type (`outsideTable[].unitTypeId`). No migration: the table is JSON on the notice.

`fee_notices.scope` gains four keys, each absent meaning «no filter»:

| Key | Type | Meaning |
|---|---|---|
| `unitTypeIds` | uuid[] | real unit types (D1), **built (BF-24)**; beside `categories`, which an old notice keeps in its wide meaning |
| `zoneIds` | uuid[] | sectors (D12); **built (BF-26)** |
| `propertyNumbers` | string[] | أرقام عقارات, saved in Latin digits (`normalizeDigits`); **built (BF-26)** |
| `unitIds` | uuid[] | one person's chosen units (D4); only with `INDIVIDUAL_CITIZEN`; **built (BF-25)** |

**What a unit's type is (BF-24, built).** The census unit's `unitTypeId`, else its card line's or its card's (0128), else the
system type of its base. Ticking a type charges units of **exactly that type**: «مسجد» charges mosques and no office, «مكتب»
charges the offices and the offices nobody typed, a card-only shop is a «محل». A switched-off type stays targetable while units
hold it; an unknown id is refused `UNIT_TYPE_NOT_FOUND`. The duplicate guard sees a type and its base as the same people and
two types of one base as apart. A منزل's census flat is read with its type and area and wins over its card's (finding 9).

**The place (BF-26, built).** A notice to building categories may name sectors (`zoneIds`) and/or a pasted list of أرقام عقارات
(`propertyNumbers`), alone or beside categories and types. The two make one **place**, the parcels the sectors list plus those
typed, and a unit is in it when its parcel is: its **building's** رقم العقار, and for a card-only unit its card's
(`BillableUnit.parcelNumber`, `parcelOf`). Unlike categories and types, which are a union, the place **intersects** them and
the states: «محل» in this sector, rented. A parcel is compared in its key form, trimmed and in Latin digits (`parcelNumberKey`),
so a card typed «٦٠٠» is in a place that lists «600». A parcel in two sectors is one parcel. The sectors are read **as they stand
each period** (`FeesService.resolvePlace`), by the preview, the issue and the nightly run alike, so a sector that gains a parcel
is billed for it from the next period, and the periods already billed stand. A sector that does not exist is refused
`ZONE_NOT_FOUND` (the run fails that notice by the code instead of billing nobody in silence; «فواتير تأثّرت بتصحيحات» counts its
bills out with the unreadable ones). A pasted parcel that no building and no card has is **not refused**: the preview lists it
(`notCharged.parcelsWithNothing`). The duplicate guard calls two notices the same only when their places share a parcel. The
sector's rule that a parcel is in one sector at a time is the zones service's, so a parcel found in two is still billed once. Suites:
`fee-place-targets.integration.spec.ts`, `place-plan.spec.ts`. The preview's count by sector is BF-33's; the screens that pick the place are BF-32's.

**One person's units (BF-25, built).** A notice to one named person may charge only some of what he holds: `targetCategory` /
`targetCategories` (his shops) and `unitTypeIds` narrow his units by kind, `unitIds` picks them one by one, and a unit is
charged when it passes every filter the notice names. A unit is chosen by the census unit's id, its card line's, or, for a card
with neither, the card's. The kind of file (`residences`) is not read for one person. `resolveTargets` still answers that one
person; the planner (`planCharges`, `flatBearing`) narrows his units, so the preview, the issue and the nightly run agree, and
a FLAT notice charges him once if he bears at least one chosen unit (BF-21). The preview and the issue refuse a unit he holds no
current claim on (`UNIT_NOT_HELD_BY_CITIZEN`, read through `holdingsOf`, so «holds» means «would be charged»); the nightly run
does not refuse, it charges what he holds that night, so a unit he sold is simply not charged in the next period (D14). The
duplicate guard sees two notices to one person as the same thing only when a unit and a kind are common to both. Suites:
`fee-one-person-scope.integration.spec.ts`, `one-person-plan.spec.ts`. The screens that choose the units are BF-32's.

**The rollback rule** (BF-02, built): the stored scope's reader is strict, so a build that meets one of these keys
refuses the notice (`FEE_NOTICE_SCOPE_UNREADABLE`) and the run records it FAILED, billing nobody. The strict reader is
on `main` before any of BF-12, BF-24, BF-25 or BF-26 merges.

**The readers that list notices** (BF-73, built) read such a notice through `readableScopeOf`, which answers `null`
where `scopeOf` refuses, so one notice cannot fail them all: «إشعارات الرسوم» names it with its filters unknown
(`scopeUnreadable`) and keeps «إيقاف الإشعار»; the duplicate check lists it as a possible duplicate the clerk confirms
by id (`scopeUnreadable` on the duplicate), never a refusal of every similar notice; «فواتير تأثّرت بتصحيحات» leaves its
bills out and counts them (`totals.scopeUnreadable`). Whatever bills — the issue, the preview's own scope, the
recurring run — keeps the strict reader. BF-73 reaches `main` with BF-02, before BF-24, BF-25 or BF-26.

### 5.2 Preview v2 (BF-33)

The preview answers who pays what for which unit: the people and their charges, paged; figures by payer, by unit type,
by state and by place; what is left out, by reason (exempt, uninhabitable, held, out of scope, already charged by
another notice of the fee type, outside the bracket table, unassessable); and the units already charged this period.
It is the same function as the issue's plan (`planNotice`), so the two cannot disagree; the harness checks it.

**Built (BF-33, partly; `fees/preview-summary.ts`, pure, over the plan the issue writes).** `POST fees/notices/preview`
now also answers `people` (reached, charged, not billed with the reason per person, and those charged only as a part of
a shared unit) and `breakdowns` (the charges by payer role, with «مالك وحدة شاغرة» apart, by unit type, by property kind
and by state; each unit once, every grouping adds up to `expectedRevenue`; empty under FLAT, whose charge has no unit).
`POST fees/notices/preview/payers` pages the people the notice would bill (`limit` 25 by default and 100 at most,
`offset`, a name `search` with the Arabic spellings folded), and `POST fees/notices/preview/payers/:citizenId` lists one
person's charges: code, رقم العقار, type, area or bracket, part, amount, role and state. All three are `FEE_ISSUE_ROLES`
(never «مشاهد فقط») and write nothing. The plan is read again for each page and kept nowhere. A person's reason is the first
that applies: unassessable, already charged, a co-owner pays, exempt or uninhabitable, held, out of scope, not borne,
outside the table, in conflict, else nothing held.

**Built since (BF-33, second part).** `POST fees/notices/preview/left-out` pages **the units left out under one reason**, each
unit once, searchable by unit code or رقم العقار and sorted by parcel then unit; a unit left out for two reasons (a tenant's
card of the unit its owner pays) is once in each list. It names units, never people (a row counts its holders). The
preview's `leftOut` is the heading of each list, from the same read, so a count and its list agree. `breakdowns.byZone`
groups the charges by the zone the parcel is in (`key` the zone's code, `label` its name, null for a parcel in no zone).

**The units charged (BF-34).** The preview answers `chargedUnits`, the distinct units its plan charges (a co-owned unit is several charges and one unit), null under FLAT: the review's sentence and figures read it, so no number on that screen is added up in the browser.

**What a notice does not aim at (BF-33, built with BF-24 to BF-26).** The planner also notes a reached person's units that the notice's own filters leave out, each once under one reason, ahead of the rules that judge a unit it does aim at: `OUTSIDE_PLACE` (the unit's parcel is not in the place), `NOT_CHOSEN` (a notice to one person that named other units), `UNCONFIRMED_TYPE` («نوع غير مؤكد»: a unit nobody typed whose base a ticked custom type sits on; it is read as its base's system type, so that notice does not charge it) and `NOT_TICKED` (a kind or type not ticked). A notice on a custom type therefore **reaches** the holders of untyped units on its base, bills none of them, and tells the clerk how many units might be that type. A person billed nothing gets the first of these reasons that applies instead of «لا وحدة تُحتسب عليهم». They are notes only: a charge is never changed by them. A pasted parcel nobody holds stays `notCharged.parcelsWithNothing` (BF-26). Suites: `left-out-targets.spec.ts`, `fee-preview-left-out-targets.integration.spec.ts`.

**Measured (BF-33).** On a synthetic town of 5,000 households, each an owner of a flat of their own in a counted building
(`fee-preview-scale.integration.spec.ts`, `PREVIEW_SCALE=5000`, Postgres 17 in Docker on a laptop): the preview 1.6 s, a page
of payers 1.7 s, a name search 1.9 s, one payer's charges 1.9 s, a page of units left out 2.0 s; 1,000 households took
0.3–0.4 s each. It is roughly linear (about 0.35 ms a household; re-measured 2026-12-06 after the reasons above: the preview 2.4 s, a page of payers 2.2 s, one payer's charges 2.2 s, a page of units left out 2.3 s, on the same laptop with its Docker running), and each call re-plans the whole notice, so a town of
20,000 would take about 7 s a call. **The cost that mattered was the export, and BF-33a fixed it:** the frontend read the payer list 100 rows a
time for «تصدير CSV», so 5,000 payers were 50 calls, about 85 s, each re-planning the whole notice. `POST fees/notices/preview/payers/export` takes the page's body without `limit` and `offset`, reads the preview once and returns every row in the page's order (`payersMatching`), the same roles, the same row and no رقم مرجعي; the export is one call of about one preview's time. More than `FEE_PREVIEW_PAYERS_EXPORT_MAX` (20,000, four times the size measured) people is refused with `FEE_PREVIEW_EXPORT_TOO_LARGE`, never cut, so a file is whole or not made. Not yet measured against the real API: the real-API pass is the pre-merge check.

**Not built.** The reasons that need BF-24 («نوع لم يُشِر إليه الكاتب», «نوع غير مؤكد») and the place filters of BF-26; the رقم
مرجعي on a payer's row (a payer row carries the name only); the total by fee type (a notice has one); and the
5,000-household timing, which is not measured. A person charged before 0129 (a bill with no charge rows) reads as
«nothing held» when not billed, not as already charged.

## 6. The fee-type catalogue (BF-27, BF-28, BF-29)

«أنواع الرسوم» on its own screen, the manager's (`FEE_TYPE_ADMIN_ROLES`, a new set). A notice picks a type in place of
today's free title (R11, BF-29); the title stays, typed, for the paper. A type in use is switched off, never deleted.

**Built (0127, BF-27; BF-28).** Two system types are seeded, each yearly, on the occupant, with its article:
«القيمة التأجيرية» (Law 60/1988, arts. 3 and 4) and «رسم صيانة الأرصفة والمجارير» (art. 79). «رسم النظافة» is **not**
seeded: no article for it is on record, so it is the manager's to add with its basis (a question to the user). Art. 78
(building sidewalks and sewers, on the owner, once) is a candidate seed the user has not decided. `FeeTypesService` and
`FeeTypesController` (`t/:tenantSlug/fee-types`: `GET` for every staff role, `?includeInactive=true`; `POST` and
`PATCH :id` for the manager; Tier 1 `FEE_TYPE_CREATED` / `FEE_TYPE_UPDATED` under `FeeType`; no delete) follow
«أنواع الوحدات». One frequency per type (S5): once a notice names a type its frequency is fixed
(`FEE_TYPE_FREQUENCY_IN_USE`), checked under the type's row lock and refused again by the trigger `fee_types_guard`,
which also keeps a system type system and a custom one custom. A taken name is `FEE_TYPE_NAME_TAKEN`. The screen is
`fees/types`, linked from the fees page's «المزيد».

## 7. Fines (BF-40, BF-41)

**Built (BF-41), 2026-12-06:** the screens are in the frontend — the clerk's form is the third kind of «إصدار مطالبة», the manager's queue is `fees/fines`, the list of types is `fees/violation-types`, and a fine's bill carries its chip, type, reference and property wherever a bill is read (apps/frontend/CLAUDE.md); driven in a browser on a mocked API only. **Built on the server:** the four steps below are `ViolationFinesService` (record, approve, cancel; apps/backend/CLAUDE.md), under its own «FIN-» book, with «أنواع المخالفات» beside «أنواع الرسوم». A fine tied to a property carries its رقم العقار on the bill's one line, so «المستحق على عقار» and «براءة ذمة» see it **before BF-14** makes every reader read charges; BF-14 will read the `FINE` charge instead. The late penalty skipping a fine is BF-42's. The screens are the next PR.

1. A clerk records a fine: the person, the type, the reference (required), the date, the amount, optionally a
   property. It is `PENDING_APPROVAL` and owes nothing yet.
2. The manager approves it: it takes its «FIN-YYMM-NNNN» number and raises a `FINE` charge. It reports under its own
   revenue article and is never penalised (`lateFeeApplies` false).
3. Tied to a property, its unpaid charge blocks that property's «براءة ذمة».
4. Cancelled only with a reason, before or after approval; once money is on it, by the same rule as a bill
   (`billCancelRefusal`).

## 8. The late penalty, art. 109 (BF-42, BF-43, BF-44)

- **When it starts.** The end of the art. 107 period: two months from the day after the charge is notified (its
  bill's due date for a notice — a supplementary bill's is the one §9 sets (BF-76) — and the notification for a direct
charge), ending at the close of the
  working day; a period ending on a holiday runs to the next working day. «متأخرة» is already read by the municipal
  day (BF-43, built: `isOverdueOn` and its SQL twin `overdueSql`; a due date is a calendar day stored at 00:00 UTC of
  it, never an instant).
- **How much.** The bill's own rate (`citizen_payments.latePenaltyPercent`, 2% unless the billing said otherwise;
  BF-89, below) of the charge's **unpaid** amount for each month late, a part of a month counted whole. Never on the
  penalty itself.
- **How it is kept.** One `LATE_PENALTY` charge per overdue charge (`penaltyOfChargeId`), recomputed by a nightly job;
  it stops growing the night the charge is paid (frozen, never reduced afterwards).
- **Payment order** (S3): within a bill, a payment settles the fee first, then its penalty; across bills, the oldest
  due first.
- **Waivers.** Only by «شطب» with a decision (an amnesty by budget law is one decision over many charges).
- Only on a charge whose fee type says `lateFeeApplies` **and whose bill does** (BF-89, below).

**Built (BF-88, BF-89, BF-90, 2026-12-09; the product owner's decision of 2026-12-09).** Art. 109 is chosen **per
billing**, not on every bill. Migration 0134 adds `system_settings.latePenaltyPercent` (the municipality's rate, % a
month, 2 to start) and `lateFeeApplies` / `latePenaltyPercent` on `fee_notices` and `citizen_payments` (true and 2
by default, so every bill issued before reads as it always did; a CHECK holds each rate in (0, 100]).

- **The choice.** A fee notice and «تكليف مباشر» each send `lateFeeApplies` and, optionally, `latePenaltyPercent`
  (`feeNoticeFields`, `chargeCitizenSchema`). Absent, the box is the fee type's switch (on with no type, as for a
  charge) and the rate the setting (`latePenaltyTermsOf`, `fees/late-penalty-terms.ts`). A type whose switch is off
  keeps it off: `true` sent under it is refused, `FEE_LATE_PENALTY_TYPE_OFF` (the preview and the issue alike).
- **Fixed at issue.** The issue writes the terms on the notice and on every bill; the recurring run and a
  `SUPPLEMENTARY` bill copy the notice's, `chargeIndividual` writes the charge's. A retry compares the terms it sent.
  The `FEE_ISSUED` audit row carries them. Nothing reads the setting after issue: the manager moving it (settings ›
  المالية, `LATE_PENALTY_RATE_MANAGER_ONLY` for anyone else) reaches only billings issued after.
- **Read by the bill.** `latePenaltyOf` takes the charge's `ratePercent` (the bill's), computed in hundredths of a
  percent so 2.25% of a USD fee rounds to the cent once; `LatePenaltyService` skips a bill whose `lateFeeApplies` is
  false in both of its queries; `penaltyReading` (`bill-charges.ts`) reports the bill's rate, which the bill's penalty
  line already shows (`penalty.ratePercent`). The constant `ART_109_PERCENT_PER_MONTH` is gone.
- **A credit pays from when it was applied** (the finding of the 2026-12-08 train, billing-release-plan §6). An
  allocation with no receipt (a credit spent, `creditUseId`; a charge lowered into a credit, `creditId`) counts from
  its own `createdAt`; one with a receipt from the receipt's `occurredAt`, as before. Both queries of the job, and
  `billChargeLines`, read it so (`COALESCE(t."occurredAt", a."createdAt")` over a `LEFT JOIN`). Before, a credit's
  part was not seen and the penalty ran on the whole fee.
- **Screens** (BF-90). On «الرسم»'s schedule and on «تكليف مباشر»'s step, the box «تُحتسب غرامة التأخير» and, while it
  is ticked, the rate «… % شهرياً», seeded from the setting; a type that takes no penalty draws the box unticked and
  locked with the line that says why, and changing the type asks before it resets a box the clerk changed. The review
  reads «بلا غرامة تأخير» or «غرامة تأخير 3% شهرياً»; «إشعارات الرسوم» marks a notice with none or with another rate
  than today's setting.
- **Pinned** by `late-penalty.spec.ts` («a bill’s own rate») and on PG17 by
  `scenarios/late-penalty-per-billing.integration.spec.ts`: the terms stored per bill, the type-off refusal in the
  preview and the issue, a setting moved to 5% leaving an older bill at 2%, a non-manager refused, figures on 1 April
  and 1 June for each case, three credit cases (with the credit date read back to the receipt's, the suite fails on the
  old figures), and `billChargeLines` agreeing on the months and the rate.

**Built (BF-80, 2026-12-06; D3-663, found in BF-42).** «العطل الرسمية» (`fees/holidays`): the days the office is
closed, kept by the manager (`FEE_TYPE_ADMIN_ROLES`, read by every staff role), a day and its names, listed once
(`PUBLIC_HOLIDAY_DAY_TAKEN`), corrected or deleted freely, Tier 1 (`PUBLIC_HOLIDAY_CREATED` / `_UPDATED` /
`_DELETED`). Table `public_holidays`, migration 0132, nothing seeded. `PublicHolidaysService` keeps it; the nightly
`LatePenaltyService.run` reads the whole list once and hands it to `latePenaltyOf`, whose `holidays` argument defaults
to none, so a reader that states a penalty must pass the same list or it disagrees with the job on a deadline that
falls on a holiday (Abed's #371 explainer, `penaltyReading` in `bill-charges.ts`, still passes none). A day listed after
a month was counted moves the deadline, so the job lowers the penalty by the history rule below (a fee paid on the day
the holiday makes the last day is in time); a day taken off the list raises it again the next night, on a settled bill
too: the job reads a paid fee with no penalty (BF-87) and reopens its bill, so the list as it stands is the one rule (the
product owner, 2026-12-08; a day removed by mistake is undone by «شطب» of the penalty). A penalty paid or written off is
never touched again; one the job itself lowered to nothing (`CANCELLED`: nothing else writes that on a charge of a live
bill, a waiver is `WRITTEN_OFF`) is judged again, and comes back on the same row (`penaltyOfChargeId` is unique) with the
bill reopened, so a day listed and then taken off restores what it cancelled. Cases: `late-penalty.spec.ts` (a
deadline on a listed day, a listed Friday running to Monday, two listed days in a row) and the PG17 suite
`scenarios/public-holidays.integration.spec.ts` (listed ahead, taken off, listed after its night, listed and taken off again, a written-off penalty left alone).

**Built (BF-42, 2026-12-06).** The rule is `latePenaltyOf` in `fees/late-penalty.ts` (pure, `late-penalty.spec.ts`);
the nightly run is `LatePenaltyService.run` behind `LatePenaltyJob` (`background-jobs/late-penalty.job.ts`, 02:30
UTC, half an hour after the recurring run, every municipality through `TenantRunner.runAsTenant`, one failing never
stopping the others). No migration: 0129 and 0130 hold everything it writes. How the bullets above are read:

- **The deadline** is the date two months after the bill's due day, clamped to the month's last day (due 31 December
  gives 28 February), then moved past a Saturday or a Sunday (the user's decision of 2026-12-06) and past a public
  holiday the municipality lists (`paymentDeadline`; BF-80, below), as many days as it takes: a holiday on a Friday runs
  to the Monday. Only the first late month waits on the deadline; the later ones stay anchored on the due day.
- **The months.** The first begins the day after the deadline; the k-th (k ≥ 2) the day after the date k + 1 months
  after the due day, each anchored on the due day so a clamped month never drifts the next (`lateMonthStarts`). Due 31
  January: nothing until 31 March, 2% from 1 April, 4% from 1 May.
- **What is unpaid** is measured as each month begins, at 00:00 on the municipality's clock (`municipalDayStart`): the
  charge less its allocations whose receipts' `occurredAt` came before that instant, reversals included, and a
  credit's allocation, which has no receipt, by its own `createdAt` (BF-89). Each month's
  2% is summed, then rounded once: whole pounds for LBP, cents otherwise.
- **Where it stands.** On its charge's own bill, whose `amount` grows by the same figure, so the bill stays the sum of
  its standing charges and every reader of what is owed sees it without a change (BF-14). A penalty is a charge, never
  money: no ledger row, no allocation, no treasury entry, so a closed treasury day does not stop it.
- **Frozen, and lowered only by a receipt's date.** "Never reduced afterwards" is read by the receipts' own dates: a
  payment dated today never lowers the figure, since the months before it began unpaid. A receipt dated earlier — a
  collector's round entered days later, which any clerk may date up to `BACKDATE_WINDOW_DAYS` (30) back, or a
  receipt reversed and entered again with the day it was taken — says the fee was paid by then, so the months it
  covers were never late. The job lowers the penalty to what that history gives, never below what has been paid toward
  it (status PAID when that is all of it), and CANCELLED, keeping the figure it was raised at, when that is nothing; a
  bill the lowering leaves fully paid is settled by the ledger's own rule (`PaymentLedgerService.settleIfCovered`:
  PAID, `paidAt` the last receipt that still stands). Without it, a town whose bills share one due date would owe a
  month's 2% on every payment taken in the deadline's last week and entered after the 1st. **This reading is the
  implementer's, made on 2026-12-06 with no one to ask; it is for the product owner to confirm** (the alternative,
  never lowering, leaves those penalties standing until each is written off with a decision).
- **What it never touches.** A fine or a penalty (the kinds are `PERIODIC`, `SUPPLEMENTARY`, `DIRECT`); a charge
  cancelled or written off on its own (its penalty stays as it stood, neither grown nor lowered); a fee type with
  `lateFeeApplies` off (from the night it is switched off, the same); a penalty no longer OPEN (paid, cancelled, or
  waived by «شطب»); a bill CANCELLED or WRITTEN_OFF; a PAID bill, unless its fee was paid after the deadline with no
  penalty yet (below, BF-87); a bill waiting for a clerk's review of a reported transfer
  (PENDING_REVIEW), left for a later night. A cancelled bill cancels its penalty with its other open charges
  (`cancelChargesOfBills`). Bills with no charges («ARR-», a request's fee, «تكليف مباشر», notices issued before 0129)
  carry no penalty: an old debt's penalty comes from the books (old-debts plan). **A `DIRECT` charge by its source**
  (BF-85, decided 2026-12-07): #366 writes an old debt, a request's fee and a «تكليف مباشر» as `DIRECT` charges, told
  apart by `line.source`. `ARREARS` and `REQUEST` are never penalised (`UNPENALISED_DIRECT_SOURCES`, in `latePenaltyOf`
  and in both queries of the job, so a charge there is neither found nor touched); `DIRECT`, or no source, is penalised
  like any fee. The comparison is `COALESCE`d: a `DIRECT` charge with no `line` must stay in, and `NOT (… = NULL)` would
  have dropped it. Pinned by `late-penalty.spec.ts` and the PG17 case in `scenarios/late-penalty.integration.spec.ts`
  (with the exclusion emptied, the old debt draws 22,000).
- **A typeless charge** (a notice issued before 0127) is penalised: the law binds the municipality to collect, and only
  a type can say otherwise.
- **Idempotent and safe to run twice.** The figure is computed from history and written only when it differs from what
  is held. Bills are read without a lock, then batched (`APP_CONFIG.latePenalty.billsPerTransaction`, 200), each batch
  one transaction behind the bills' `FOR UPDATE` in id order (`lockInvoices`, as every payment takes them) and read
  again under it, so a payment or a second process between the read and the write is counted, and two processes
  (several pm2 instances) write once. A missed night costs nothing: the next one counts every month since, at the same
  figures, **a fee paid in full during the missed nights included** (BF-87, D3-670; the product owner, 2026-12-08). The
  job also reads a fee charge PAID with no penalty whose receipts reach past the due day plus two months (the earliest a
  deadline can fall), on a bill owed or PAID; the history raises what was late, and a PAID bill reopens for it (UNPAID,
  no `paidAt`, as a reversed receipt reopens one; the audit row says `billReopened`, the night's row counts
  `billsReopened`). A fee paid in time gives 0 and nothing is written. Every penalised bill therefore carries a penalty
  row from its first late night, and is read again only while the fee or the penalty is open.
- **The night of the 1st.** The run sees the day at 02:30 UTC (04:30 or 05:30 in Beirut). A bill paid in full in the
  hours between midnight and the run is PAID when the run looks; since BF-87 the same run reads it as a paid fee past
  its deadline and raises the month it began unpaid, so the citizen is no longer let off those few hours.
- **Recorded.** One Tier 1 audit row per penalty — `FEE_LATE_PENALTY_RAISED`, `FEE_LATE_PENALTY_GROWN`,
  `FEE_LATE_PENALTY_LOWERED` (with `paidToward`, and `billSettled` when the lowering settled the bill) — filed as
  `FeeCharge` by the penalty's id, the actor SYSTEM, the facts in ids and figures (the charge, the bill and its number,
  the liable citizen's id, the period, the deadline, the months, the amount, the night), never a name; and one
  `FEE_LATE_PENALTIES_RUN` row for a night that wrote anything, filed as `LatePenaltyRun` with the day as its id and the
  night's counts. Not a `billing_run_entries` row: that table keys on a notice (NOT NULL, one per notice and period),
  and a night spans every notice. The event `fee.late-penalties.changed` (`EVENTS.LATE_PENALTIES_CHANGED`, counts only)
  clears the dashboard's cache.
- **One penalty per fee** (0130's unique key). «شطب» of the penalty alone therefore ends art. 109 on that fee: later
  months add nothing while the fee stays unpaid (§11).
- **Pinned** by `late-penalty.spec.ts` (the deadline, a year of months, the acceptance, part payments, reversals, the
  boundary instants in summer and winter, rounding, what it does not reach) and on PG17 by
  `scenarios/late-penalty.integration.spec.ts`: eleven bills due 31 January 2027 judged night by night to February
  2028 — unpaid, paid on 10 May, part-paid, cancelled, written off, a type switched off, paid in time, a receipt dated
  before the 1st and entered after it, one entered in part, one reversed and entered again, a penalty waived — with the
  money tables untouched and each bill's amount the sum of its standing charges throughout.

## 9. Due dates and days

A due date is a calendar day (BF-43). It stays a `TIMESTAMP(3)` holding 00:00 UTC of the day, read with
`calendarDayOf`; turning the column into `DATE` is a later contract change no ticket needs yet.

**A supplementary bill's due date** (BF-76, the user's decision of 2026-12-06). It is the day the bill is raised plus
the period's own grace: the period's due date less its first day (`billingDayOfPeriod`). An annual fee due 31 March
gives 89 days (90 in a leap year), so a unit charged on 10 November 2027 is due 7 February 2028. A bill raised on the
period's first day is due on the period's due date, and none is ever due before it. `supplementaryDueDate`
(`fees.service.ts`) is the rule and `FeeNoticesService.writeCharges` applies it to every `SUPPLEMENTARY` bill; a
`PERIODIC` bill keeps the period's due date. The late penalty then runs from the bill's due date like any other's
(§8). Before BF-76 a supplementary bill took the period's due date, so a charge raised late in the period was overdue
the day it was written.

## 10. Migrations and release

The tenant chain stands at **0125** on `develop` (2026-12-03, every unmerged branch checked; none holds a higher
number); BF-2A's `0126` took the first number, so the four below each moved up by one. The sprint's migrations, in order, each in its own `chore/migration-NNNN` PR merged before its code
([database.md](database.md#migrations)):

| # | Ticket | What |
|---|---|---|
| 0126 | BF-2A | `VacancyEndReason.RENEWED` — **written, `chore/migration-0126`** |
| 0127 | BF-27 | `fee_types`, `fee_notices.feeTypeId` (nullable), the two seed types — **written, `chore/migration-0127`** |
| 0128 | BF-22 | `property_entries.unitTypeId`, `building_units.unitTypeId` (nullable, FK `unit_types`) — **written, `chore/migration-0128`** |
| 0129 | BF-10 | `fee_charges`, `payment_allocations`, their indexes and the unique keys of §2.1 — **written, `chore/migration-0129`** |
| 0130 | BF-40 | `violation_types`, `violation_fines`, `fee_charges.penaltyOfChargeId`, `fee_charges.violationFineId` — **written, `chore/migration-0130`** |

The next free number is **0131**.

Re-check the numbers across every unmerged branch before each PR (`git branch -r --no-merged origin/develop`):
parallel branches reuse numbers and nothing errors.

The release order (BF-72), worked out in full — the merge order of every pull request, the releases B0–B4, the
rollback of each, the production pre-flight counts and the test pass on `develop` (there is no staging) — in
[billing-release-plan.md](billing-release-plan.md):

1. **BF-02's strict reader reaches `main` first**, in a release of its own, before any build that writes a new scope key,
   **with BF-73** (#307), so the build a rollback returns to still lists a notice whose scope it cannot read.
2. The migrations, each its own PR to `main`, additive only.
3. The code, behind the migrations it needs.
4. **The contract release**, last and on its own (BF-15): the shared unit bill machinery and the JSON-line readers
   retired, `fee_notices.title` no longer the fee's identity. Destructive DDL, if any, waits for this release.

Rollback: a build may be rolled back across every release but the contract one, because each reads what the earlier
builds wrote (expand, then contract). The legal adviser's confirmation of D14 and S9 is a gate before the release
(BF-71).

## 11. Found during the sprint

Filled by each ticket's sweep: a bug or gap found outside its ticket, filed in the sprint with the label
`found-in-sprint`.

| Found in | What | Ticket |
|---|---|---|
| BF-01 | S7 (credits on the file) has no ticket: the correction of a paid charge needs `citizen_credits`, its use against later charges, and its refund voucher | BF-74 (D3-495) |
| BF-12, BF-84 | The recurring run chose `PERIODIC` or `SUPPLEMENTARY` by whether the period already held a bill: a period whose first night billed nothing and whose first bill came later was raised `PERIODIC`, with no months left and the period's due date, a year charged to a unit that began in September | Fixed on `fix/billing-first-bill-empty-period` (review of 2026-12-10). The first completed assessment survives a later failure (0136), and the unit's own start determines proration (§3.5). Covered in `billing-scenarios.integration.spec.ts`. |
| BF-87 | A holiday listed after a night's penalty cancelled it, then taken off again, left the penalty `CANCELLED` for good: the job skipped every penalty no longer OPEN, so the bill stayed settled without the money it owed | Fixed on `fix/billing-first-bill-empty-period` (review of 2026-12-10): a `CANCELLED` penalty is judged again and restored on its row (§8); `scenarios/public-holidays.integration.spec.ts` |
| BF-12 | `writeCharges` read the people it bills without holding them: a «دمج ملفين» committing between the read and the insert left a new bill on the absorbed file; and a lock added there, taken after a run's notice row, deadlocked with a merge re-aiming that notice | Fixed on `fix/billing-first-bill-empty-period` (review of 2026-12-10): `FOR SHARE` in id order, the merge takes the notices first (docs/gotchas.md); `scenarios/billing-citizen-lock.integration.spec.ts`. «تكليف مباشر», an old debt's bill and a fine's approval do not read the file this way: not covered |
| BF-02 | After a rollback, one notice whose scope this build cannot read fails the whole «إشعارات الرسوم» list, the duplicate-notice check of every similar new notice, and «فواتير تأثّرت بتصحيحات», since each reads every notice's scope through `scopeOf` | BF-73 (D3-494); blocks BF-24, BF-25, BF-26 |
| BF-2A | A holding no census unit backs that states «شاغرة» could never carry a «تأكيد الشغور», and so stayed out of every occupancy fee on the card's word | Decided by the user (2026-12-03) and built in BF-2A: held as unproven relief |
| BF-2A | Renewing a lapsed confirmation needed an end reason that is true of it (`RECORDED_IN_ERROR` and `NO_LONGER_VACANT` are not) | `RENEWED`, migration 0126, built in BF-2A |
| BF-62 | Billing every filing's cards (S8) would charge cards the file, the edit form and the census sync do not read | Decided by the user (2026-12-03): carry the cards forward on attach (§3.7); its own PR |
| BF-12 | A unit with charges cannot be deleted: `fee_charges.unitId` is RESTRICT, and the delete paths (`UnitsService.deleteUnit`, «حذف تصحيحي» and «دمج كدوبلكس» in `UnitCorrectionService`) do not ask first, so the delete fails on the foreign key rather than with a coded refusal | Fixed in BF-75 (D3-658): `assertNoCharges` (`fees/charged-units.ts`) refuses with `UNIT_HAS_CHARGES` on those three paths and on the building delete, whose cascade reaches the units; a charge in any status counts; «دمج كدوبلكس» refuses rather than moving the upper flat's charges (decision of 2026-12-06) |
| BF-12 | «دمج ملفين» moves the absorbed person's bills but not their charges (`fee_charges.liableCitizenId`), so a merged bill's charges name the absorbed file | Fixed in BF-14 part 1: the charges move with their bills |
| BF-12 | A supplementary bill is due on the period's due date (`dueDateInCurrentPeriod`), so a charge raised late in the period may be overdue the day it is raised; art. 107's two months run from notification (§8) | Fixed in BF-76 (D3-659): due the day it is raised plus the period's own grace, never before the period's due date (§9) |
| BF-21 | The wizard hides «من يدفع» under FLAT and sends no states, so the payer for a FLAT notice aimed at a type comes from the fee type's bearer alone | **fixed in BF-77 (D3-660)**: the wizard asks it, and the server stored no states under FLAT until the same change |
| BF-29 | Revenue by fee type is not reported, and a period's bills from before 0129 of another notice of the same type are not seen by the once-per-type check | Fixed in BF-78 (D3-661): `GET fee-types/revenue` and «الرسوم حسب النوع»; `chargedInPeriod` reads every notice of the type's legacy bills (§3.6) |
| BF-13 | «شطب» of one charge lowers the bill's `amount`, so until the reports read charges (BF-14) the forgiven part counts as never billed rather than written off, and the bill's `assessment` lines still list the forgiven unit (BF-15) | Checked in BF-14 part 4: the town's figures leave every write-off out of what was billed, a bill's `writeOffAmount` and a charge's alike, so the two agree (the invariant suite holds it); the `assessment` lines stay BF-15 |
| BF-74 | A credit is written once and stays on its file, but «دمج ملفين» moves the bills and charges: an open credit on the absorbed file would be stranded | **Fixed in BF-83** (D3-666, migration 0133): the merge carries every credit with its uses and the undo carries them back; the refusal `MERGE_ABSORBED_HAS_CREDIT` is gone (§2.4) |
| BF-13 | No screen offers «شطب» of one charge or a payer other than the bill's citizen yet: the route and the ledger take both, the counter pages send a payer only on a shared bill | «شطب» of one charge: fixed in BF-79 (D3-662), «شطب البند» on the cash page. The payer: #366 (BF-14) |
| BF-42 | Art. 107's period runs to the next working day, and only Saturday and Sunday are known as non-working: a public holiday the deadline falls on is counted as a working day until the manager can keep a list of them | Fixed in BF-80 (D3-663): `public_holidays` (0132), the screen `fees/holidays`, read by the nightly job (§8) |
| BF-42 | One penalty per fee (0130's unique `penaltyOfChargeId`): «شطب» of a penalty on its own with a decision ends art. 109 on that fee, so later months add nothing while the fee stays unpaid. An amnesty that forgives the penalties accrued to a date and lets later ones run cannot be expressed | not filed: for the product owner to decide whether such an amnesty is wanted (raised in the BF-42 PR) |
| BF-75 | `violation_fines.unitId` is RESTRICT too (0130): a fine recorded on a unit and not yet a charge (awaiting approval, or cancelled before it) would make the same four delete paths fail on the key. Nothing writes `violation_fines` yet; BF-41 is the first writer | Fixed in BF-81 (D3-664): `assertNoViolationFines` (`UNIT_HAS_VIOLATION_FINES`) on the same four paths, a fine in any status; the duplex merge refuses rather than moving it |
| BF-23 | A منزل card has no أسهم (`PROPERTY_FIELD_MAP.HOUSE`), so a house two people hold on their own cards with no census unit behind it is a `card:` unit key on each, each billed whole (audit 8c). D16's parts come from the census unit's owner spells, which a surveyed house has; the plan does not say whether a card-only house asks for أسهم | not built, not filed: for the product owner to decide whether a card-only co-owned house asks for أسهم or waits for its census unit (raised in the BF-23 PR) |
| BF-23 | The census matrix inside a citizen's مبنى card (`building-unit-picker`) adds a census unit with its own «إضافة وحدة», which offers the bases only, and its tiles name units by base | Fixed in BF-82 (D3-665): the same picker as the matrix view's, `unitTypeId` sent with the base, tiles named by `unitTypeLabel` |
| BF-63 | A unit read habitable again mid-period was charged the whole period by the supplementary run, the months it was exempt included; S10 did not cover it, and `building-census-plan.md` said a period already billed stays so | Decided 2026-12-07 (the months left) and built in BF-84 (D3-668, #381, on #377): §3.5 |
| BF-63 | #366 writes old debts («ARR-») and request fees as `DIRECT` charges, and BF-42's job penalises `DIRECT`: merged, old debts carrying their books' penalty are penalised again, and request fees draw a penalty nobody decided | Decided 2026-12-07 and built in BF-85 (D3-667): old debts and request fees never penalised, a «تكليف مباشر» penalised (§8) |
| BF-70 | Billing reads a person's newest filing with no tie-break, while «دمج ملفين» breaks the tie by id: two filings submitted at the same instant can leave a merged flat charged to nobody (§12.7) | BF-86 (D3-669): fixed, every reader orders by `NEWEST_FILING_FIRST` |
| BF-70 | §8's "a missed night costs nothing" fails for a fee paid in full during the missed nights: no penalty is ever raised (§12.7) | BF-87 (D3-670): fixed, the job reads a paid fee past its deadline and reopens its bill (the product owner, 2026-12-08) |
| BF-61 | Stopping a notice emits no event the quality cache hears, so «إشعار متكرر على ملف مؤرشف أو مدموج» stays up to `QUALITY_CACHE_TTL_SECONDS` (180 s by default) after the notice is stopped | not filed: within BF-61's own finding, documented |

## 12. The test matrix (BF-70)

BF-70 (D3-491) fills the grid below on the test town (`fees/scenarios/`, README there), each cell worked out by hand
from the rules it names and run through the preview, the issue and the recurring run (`expectBills`), with the
invariants checked on every bill. A cell is **built** when a suite holds it. Slices 1 to 5 build the grid. §12.1 to
§12.5 hold the rest of the ticket. §12.6 says what is not covered, and §12.7 what the matrix found.

**Basis × payer preset** (audience: a category of built property, or everyone under FLAT; D3, BF-20).

| Basis | «الشاغل الفعلي» | «المالك» | «المستأجرون فقط» | «الشاغلون بتسامح فقط» | «الوحدات الشاغرة» |
|---|---|---|---|---|---|
| PER_UNIT | built, `billing-scenarios` (D3, D16, D28, D8) | built, `billing-matrix` (D16, D28, 2026-10-07) | built, `billing-matrix` (D3; a card saying «مؤجرة» with no tenant is held, not rented) | built, `billing-matrix` (D3) | built, `billing-matrix` (D3; D8 relieves an occupancy fee only) |
| PER_AREA | built, `billing-matrix` | built, `billing-scenarios` | built, `billing-matrix` | built, `billing-matrix` | built, `billing-matrix` (D8) |
| TIERED_AREA | built, `billing-scenarios` (D16) | built, `billing-matrix` (D16; the boundary is the upper bracket) | built, `billing-matrix` (the pharmacy on its base, a shop) | built, `billing-matrix` | built, `billing-matrix` (D8) |
| FLAT | everyone: built, `billing-scenarios`; on shops: built, `billing-scenarios` (D5, BF-21) | on shops: built, `billing-scenarios` (BF-21) | `it.failing` in `billing-matrix` until BF-77 | `it.failing` in `billing-matrix` until BF-77 | `it.failing` in `billing-matrix` until BF-77 |

Slice 1 (2026-12-07, `chore/billing-matrix-slice-1`, `fees/scenarios/billing-matrix.integration.spec.ts`): the six
cells marked `billing-matrix` in the first two columns. All six held on the first run; one expectation broken on purpose
failed naming the household it got wrong.

Slice 2 (2026-12-07, `chore/billing-matrix-slice-2`, the same suite): PER_AREA and TIERED_AREA × the three narrow
presets, all six held on the first run (one expectation broken on purpose failed naming H09, in 2026 and 2027); and
FLAT × the three narrow presets as `it.failing` until BF-77 (D3-660, #375). On this branch the issue bills those people
and the recurring run bills every holder of a built unit for 2027, since the stored scope drops the states under FLAT.
With #375's backend change applied, all three pass. The day #375 meets this chain they turn red: make them ordinary
`it`. No one in a FLAT cell is «تعذّر احتساب رسمه»: FLAT prices no unit (`charge-plan.ts`, rule 6), so an unsurveyed
building (H38) is judged by its state alone.

Slice 3 (2026-12-07, `chore/billing-matrix-slice-3`, the same suite, with #352–#354 merged in): eleven cells on the
targets of §5.1, each through the preview, the issue and the recurring run.

| Target | Cell | Billed |
|---|---|---|
| a type (BF-24) | «صيدلية» × «الشاغل الفعلي» | the pharmacy's tenant |
| | the system type «محل» | the shop nobody typed and the card-only shop; not the pharmacy, a type of its own |
| | «مدرسة» + «مسجد» × «المالك» | the school's institution; the mosque stays exempt |
| | TIERED_AREA × «محل» | both shops on the shop bracket |
| the place (BF-26) | sector Z2 × built × «الشاغل الفعلي» | the four people bearing a unit on its parcels; not an archived file, land or a tent |
| | pasted «٢٠٢» and «999» × «المالك» | parcel 202's three owners; 999 listed, not refused; the mosque exempt |
| | Z1 + pasted 303 × «المستأجرون فقط» | the tenants of both, the place being the union; H38 «تعذّر احتساب رسمه» (408 is in Z1) |
| | FLAT × Z2 | each of the four once, in 2027 too: the stored scope keeps the place under FLAT (it is the states BF-77 loses) |
| one person (BF-25) | H10, his duplex chosen by `unitIds` | 180,000, two levels (D28) |
| | H29 narrowed to the base «محل» | the pharmacy he rents (an old category keeps its wide meaning) |
| | H28 narrowed to the type «صيدلية» × «المالك» | the pharmacy he owns |

All eleven held on the first run; one expectation broken on purpose (H32 dropped from Z1 + 303) failed naming H32 in
2026 and 2027. The harness gained `town.zone(code)` and `town.unitType(figure | { base })`, and `expectBills` passes on
`unitTypeIds`, `zoneIds`, `propertyNumbers` and `units` (one person's units by the town's keys).

Slice 4 (2026-12-07, `chore/billing-matrix-slice-4`, the same suite, no harness change): twelve cells, each target under
the bases slice 3 left out, a category and a type as one union and then cut by a place, and the kinds of file.

| Target | Cell | Billed |
|---|---|---|
| a type | PER_AREA × «صيدلية» × «الشاغل الفعلي» | the pharmacy's tenant, 50,000 (50 m²) |
| | TIERED_AREA × «صيدلية» × «المالك» | its owner, on S (a bracket names the base, a shop) |
| | FLAT × «محل» | each shopkeeper once; not the pharmacy's tenant |
| a union, then the place | «منزل» + «صيدلية» × «الشاغل الفعلي» | both houses (census unit and card) and the pharmacy's tenant |
| | the same in Z2 | the two houses: the pharmacy is in Z1 |
| the place | PER_AREA × Z2 × built | the four bearing a unit there, by their square metres |
| | TIERED_AREA × Z1 × «المالك» | slice 1's owners of parcel 101, the shop, the pharmacy and the card-only shop on S; H38 «تعذّر احتساب رسمه» |
| one person | H10 under FLAT, his duplex chosen | 100,000 once: FLAT prices no unit, so no level factor |
| | H13 under PER_AREA | 75,000, her أسهم of 100 m² |
| | H11 under TIERED_AREA × «المالك» | 750,000, his equal half of B |
| the kind of file | estates and institutions × built × «المالك» | the estate and the school; the mosque exempt |
| | «غير مقيم» × built × «الشاغل الفعلي» | the non-resident owner of a seasonal home |

All twelve held on the first run; one expectation broken on purpose (H29 added to the union in Z2) failed naming H29 in
2026 and 2027. With `residences` ticked, H38 (a resident) drops out of the unassessable list with the other files.

Slice 5 (2026-12-07, `chore/billing-matrix-slice-5`, the same suite): twenty-one cells. Ten put the three narrow
presets under each target, and eleven run each frequency, with a fee type and without. `expectBills` now takes
`frequency` and `feeTypeId`. It checks the period holding 31 March 2026 and the one holding 15 April 2027, each named by
`periodKeyFor`, and asserts that a `ONCE` notice's run writes nothing.

| Target | Cell | Billed |
|---|---|---|
| a type | «المستأجرون فقط» × «صيدلية» | the pharmacy's tenant (D3) |
| | «الوحدات الشاغرة» × the system type «شقة» | the owners of the four empty or unfinished flats nobody typed (D8) |
| | «الشاغلون بتسامح فقط» × «شقة» | the free occupant of b1-03 (D3) |
| the place | «المستأجرون فقط» × Z2 × built | the tenant of the estate's flat alone |
| | TIERED_AREA × «المستأجرون فقط» × Z2 | that tenant on B (100 m²) |
| | «الشاغلون بتسامح فقط» × Z1 × PER_AREA | the free occupant, 90,000 (90 m²); H38 «تعذّر احتساب رسمه» |
| | «الوحدات الشاغرة» × pasted 101 | the four owners; H38's building is on another parcel |
| one person | H03 × «المستأجرون فقط» | the flat he rents |
| | H05 × «الشاغلون بتسامح فقط» | the flat she is lent |
| | H09 × «الوحدات الشاغرة» × PER_AREA | 130,000, the unfinished flat's 130 m² |

| Frequency | Cell (always «المستأجرون فقط» on built property: H03, H29, H32) | Billed |
|---|---|---|
| ONCE, MONTHLY, HALF_YEARLY, ANNUALLY, each with a fee type and without | PER_UNIT, 100,000 | each tenant once in the first period and once in the next (2026 → 2027, 2026-03 → 2027-04, 2026-H1 → 2027-H1); a one-off notice never again |
| MONTHLY, typed | PER_AREA, 1,000 a m² | 100,000, 50,000, 100,000 each month |
| HALF_YEARLY, typed | TIERED_AREA | 1,500,000, 3,000,000 (the pharmacy on its base, a shop), 1,500,000 each half |
| ONCE, typed | FLAT × «صيدلية» | the pharmacy's tenant once, and never again |

Each typed cell gets a fee type of its own, of its frequency (BF-29: `FEE_TYPE_FREQUENCY_MISMATCH` otherwise), so D14's
once-per-type rule never reaches from one cell into the next. H38 is «تعذّر احتساب رسمه» in each built-property
cell under a basis that prices a unit. All twenty-one held. FLAT's narrow presets stay out until BF-77.

**Not pinned, a question for the product owner:** a FLAT notice aimed at a category reaches an estate or an institution
that bears a unit in scope (`resolveTargets` spares them only under `ALL_CITIZENS`; `flatBearing` reads no residence).
The rules (docs/municipal-tax-assessment-rules.md, «الرسم الثابت على نوع وحدة») say a FLAT notice to everyone never reaches
one, and say nothing of a FLAT on a category. Until that is decided, no FLAT cell here ticks a category the school (H27),
the estate (H31) or the waqf (H30) holds.

### 12.1 The invariants after every step

`fees/scenarios/ledger-invariants.testing.ts` reads `fee_charges` and `payment_allocations` alone, in cents, so a
one-piastre drift is a breach. The time and money suites call it after every step; the scale suite once.

| Invariant | Read as | Decision |
|---|---|---|
| No unit charged twice per fee type per period | a unit's standing fee charges (PERIODIC, SUPPLEMENTARY), per fee type (else per notice) and period, add up to exactly one unit | D14, §3.6 |
| Co-owners' parts add up to the whole | the same sum: parts, not whole units | D16, §3.2 |
| Allocations add up to what was paid | per bill, the allocations of its charges equal `paidAmount`, reversals included | BF-13 |
| A bill is its charges | per bill, its standing charges, plus what «شطب» forgave of it, equal `amount` | BF-13, BF-14 |
| Every screen's "owed" is the open charges | per person: the citizen file's `outstandingTotal` and the portal's remaining; for the town: the fee screen's `unpaidTotal` and the dashboard's `outstandingTotal` | BF-14 |
| Preview = issue = run | the preview taken before each run names the people, the revenue and each «لم يُحتسب» count the run then wrote | BF-33, §5.2 |

### 12.2 Time (`billing-time.integration.spec.ts`)

A town of its own, January 2026 to January 2027. A monthly notice runs on the 5th of each month (PER_UNIT
«الشاغل الفعلي», 10,000, on parcels 950 and 951). Beside it run a monthly notice aimed at «مكتب» and an annual
«المالك» notice on the two flats sold. Each month's change is written before its run, the way the register writes it.
The month's bills, the preview's figures (billed, revenue, held, uninhabitable, exempt, out of scope, unassessable) and
both invariant sets are checked every month.

| Month | Change | Expected | Decision |
|---|---|---|---|
| Jan | the notices issued | every occupant; the confirmed-vacant flat out of scope; parcel 951's uncounted building «تعذّر احتساب رسمه» | D3, BF-2A, BF-61 |
| Mar | a tenant in the landlord's flat | the tenant, not the landlord | BF-20 |
| Apr | an exemption granted | not charged from April, judged on the period's first day | §3.4 (`billingDayOfPeriod`) |
| May | a tenant leaves owing | his March and April stay his; the flat nobody proved empty is held | D15, BF-2A |
| Jun | the office retyped «مسجد»; two flats sold | the «مكتب» notice stops; the base notice still charges it. 2026 stays the sellers'; 2027 is the buyer's, once | BF-24, D14, D15 |
| Jul | a co-owner added | half each, EQUAL by default | D16 |
| Aug | a flat «غير صالحة للسكن» | no fee | 2026-10-07 decision |
| Sep | the exemption lifted; parcel 951's unit counted | charged again; the counted unit charged September to January | §3.4, S10 |
| Oct | the flat read habitable | charged again: a month is the whole period, so BF-84's question does not arise | BF-84 |
| Nov | two files of one person merged | the kept file holds the flat's thirteen months; the merged file nothing | D14, BF-14 |
| Dec | a file archived | no new fee; January to November stay owed | BF-61 |
| Jan 2027 | the vacancy confirmation lapses | held, charged to nobody | BF-2A |

The landlord and the new tenant pay each month. After the year each person owes what the changes left. All fourteen
cases held (thirteen months and the year's close). The merged pair's filings are dated apart; the case where they tie is BF-86's, held since its fix (§12.7).

### 12.3 Money (`billing-money.integration.spec.ts`)

One walk on one town, both invariant sets after each step:

| Step | Expected | Decision |
|---|---|---|
| Two typed notices issued: a bill of two flats, a tenant, a seller on his own parcel | one bill per person, one charge per flat | BF-12, BF-29 |
| «براءة ذمة» before | refused on 961 for the seller's 100,000, and on 960 for its four open bills | BF-14 part 2 (`clearanceBlockers`) |
| A part payment of 150,000 on the bill of two flats | the older charge PAID, the other OPEN; the bill still `UNPAID` (no partial status) with 150,000 paid | S3, BF-13 |
| The landlord pays his tenant's bill | `paidByCitizenId` the landlord; the charge stays the tenant's | D15, BF-13 |
| A bulk settlement of two bills over Whish, then the reversal of one | both PAID; the reversed bill's charges OPEN again, its allocations gone | BF-13 |
| «شطب» of one flat's charge | the bill lowered by it, the other charge still to pay | BF-13 |
| «براءة ذمة» after | the seller pays; parcel 961 owes nothing, no blocker | BF-14 part 2 |

The late penalty across the year, frozen on payment, is `late-penalty.integration.spec.ts`'s (BF-42, §8), not repeated
here.

### 12.4 Races (`billing-money.integration.spec.ts`)

| Race | Expected | Decision |
|---|---|---|
| Two clerks issue the same notice at once | one issues; the other is refused (`FEE_NOTICE_DUPLICATE` or `FEE_NOTHING_TO_CHARGE`); one charge per unit | the issue lock, D14 |
| A sale written while the run charges its unit | one 2027 charge, to the seller or the buyer, never both | D14, D15 |
| A payment on 1 April while that night's job judges the bill | the fee PAID and 2,000 OPEN, whichever goes first: the night reads a paid fee past its deadline (BF-87) | §8 |

Two runs racing and an issue racing a run are `billing-scenarios`'s (BF-12).

### 12.5 Scale (`billing-scale.integration.spec.ts`)

5,000 households, one flat each, five flats a building, seeded in bulk. One annual PER_UNIT notice goes through the
preview, the issue and the run, each timed. Every household is billed once each period, and the ledger invariants hold.
Opt-in (`BILLING_SCALE=5000`). No time budget is written anywhere, so the suite holds each step under a loose ceiling
(`BILLING_SCALE_CEILING_MS`, 120 s). Measured on 2026-12-07, on a laptop against PG17 in Docker:

| Step | 5,000 households |
|---|---|
| seed | 5.4 s |
| preview | 1,883 ms |
| issue | 5,064 ms |
| run | 5,283 ms |

A budget, if one is wanted, is for the product owner to set; these figures are the baseline.

### 12.6 Not covered

- **Fines.** A fine recorded, approved, paid and cancelled: violation fines (BF-41, #362) are not on this chain. The
  case belongs with BF-41's merge.
- **FLAT × the narrow presets.** These stay `it.failing` until BF-77 (#375).
- **FLAT on a category an estate or an institution holds.** Undecided (above).

### 12.7 Found by the matrix

| Found in | What | Ticket |
|---|---|---|
| Time | Billing reads a person's newest filing by `submittedAt` alone (`holdingsOf`, `fees.service.ts`); «دمج ملفين» breaks a tie by id (`newestOf`). Two filings submitted at the same instant can leave a merged flat on the filing billing does not read: charged to nobody. Twelve other reads had no tie-break; `unit-status.ts` had one | BF-86 (D3-669): fixed, `NEWEST_FILING_FIRST` (`infrastructure/prisma/newest-filing.ts`) in every reader and `, r.id DESC` in the raw SQL; the case in `billing-time` is an `it` |
| Money | §8's "a missed night costs nothing" fails for a fee paid in full during the missed nights: `billsPastDeadline` reads only an open fee or an open penalty, so the months it was late are never charged | BF-87 (D3-670): fixed, the product owner's choice of 2026-12-08; the case in `billing-money` |

