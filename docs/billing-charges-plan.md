# Billing charges: the plan for «MECH Sprint 5 – Billing»

Last verified against the code: `feat/billing-flat-payer-step` (on `feat/billing-payers-export`, BF-77): «من يدفع» under a FLAT notice aimed at units, and its states stored, compared and warned of (`feeStatesApply`, §2.2, §11), 2026-12-06; `feat/billing-payers-export` (on `feat/violation-fines-screens`, BF-33a): §5.2's one-call export of the payers list, `POST fees/notices/preview/payers/export`, built and no longer the cost that matters, 2026-12-06; `feat/violation-fines` (on `feat/claim-review-final`, BF-41, the screens): §7's screens built — «غرامة مخالفة» as `fees/new?kind=fine`, «غرامات المخالفات» (`fees/fines`) and «أنواع المخالفات» (`fees/violation-types`), the bill's mark everywhere a bill shows; apps/frontend/CLAUDE.md has the detail, 2026-12-06; `feat/violation-fines` (on `feat/claim-review-final`, BF-41, the server half): §7 built on the server, 2026-12-06; `feat/claim-review-final` (on `feat/billing-preview-places`, BF-34): the preview carries `chargedUnits` so the review does no arithmetic, 2026-12-06; `feat/billing-preview-places` (on `feat/claim-step-who-places`, BF-33): the preview names what a notice does not aim at (`NOT_TICKED`, `UNCONFIRMED_TYPE`, `OUTSIDE_PLACE`, `NOT_CHOSEN`) and re-measured at 5,000 households, 2026-12-06; `feat/claim-step-who-places` (on `feat/claim-review-left-out`, with BF-24 to BF-26 merged in; BF-32): the step «على من» built over §5.1's scope — see apps/frontend/CLAUDE.md, 2026-12-06; `feat/billing-place-filters` (on `feat/billing-one-person-scope`, BF-26): §5.1's `zoneIds` and `propertyNumbers` built, 2026-12-06; `feat/billing-one-person-scope` (on `feat/billing-unit-type-targets`, BF-25): §5.1's `unitIds` built, one person's units and kinds, 2026-12-05; `feat/billing-unit-type-targets` (on `feat/billing-charges-issue`, BF-24): §5.1's `unitTypeIds` built, with the rule for what a unit's type is, 2026-12-05; `feat/billing-preview-left-out` (on `feat/billing-preview-v2`, BF-33 partly, the rest of §5.2): the units left out by reason as paged lists, the breakdown by zone, and the preview's measured time on 5,000 households, 2026-12-05; `feat/billing-preview-v2` (on `feat/billing-charges-issue`, BF-33 partly): §5.2 — what the preview v2 built (the people reached and billed with the reason for the rest, the charges by payer role, unit type, property kind and state, a paged and searchable list of payers, one payer's charges unit by unit) and what it did not, 2026-12-05; `feat/billing-charges-issue` (on `feat/billing-fee-types-planner`, with
`chore/migration-0129` and `chore/migration-0130` merged in): the charge tables and fines (0129 BF-10, 0130 BF-40,
§10), the issue, preview and recurring run writing charges (BF-12, §2.3, §3.2, §3.5), a FLAT notice aimed at a type by
the payer table (BF-21, §2.2), the fee type on a notice (BF-29, §3.6), §11's findings, 2026-12-04;
`feat/billing-fee-types-planner` (on `feat/billing-payer-review-rules`, with
`chore/migration-0127` and `chore/migration-0128` merged in): the fee type catalogue (BF-27, BF-28, §6), the charge
planner (BF-11, §3.2), a second filing carried forward (BF-62, §3.7), §10's numbers and keys, 2026-12-04;
`feat/billing-payer-review-rules` (on `feat/billing-foundation`, with
`chore/migration-0126` merged in): the readers of an unreadable scope (BF-73), the payer table (BF-20), two occupants
a review conflict (BF-60), vacancy relief by the year and its renewal, worklist and count (BF-2A), the migration
numbers moved up by one (§10), BF-62's design (§3.7), the production counts for BF-2A and BF-62, 2026-12-03; `feat/billing-foundation` (on `develop@e503633c`),
2026-12-03.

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
payer table (BF-21, §2.2), and a notice's fee type deciding once per period across notices (BF-29, §3.6). Payments
against charges (BF-13), the JSON readers' retirement (BF-15), fines' routes, the late penalty and scope v2 are still to
come, and nothing here describes production.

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

**`citizen_credits`** (S7; BF-74, D3-495). A credit on a person's file: the amount, the currency, why
(a correction or an appeal on a paid charge), the charge it came from, and its uses (allocations of the credit to later
charges) or its refund voucher.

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

A unit first billable after its period was billed gets a `SUPPLEMENTARY` charge the next night, for that period, if
nobody has been charged for it that period.

- **Occupied before the period began, found or released late** (surveyed in June, released from review in May):
  the **whole period**.
- **Occupancy began during the period** (a new building first occupied in September, a first tenant): the **months
  left**, the month it began counted whole (art. 11): an annual fee of 120,000 for occupancy from 10 September is
  4 months = 40,000.

The cause comes from the unit's history (the census `fromDate` of the first live spell, the building's creation,
the hold's release), and the clerk can correct it on the preview of the next run (BF-12).

**Built (BF-12), in part.** The recurring run processes a notice's first period too, so a unit that became billable
after the issue is charged the next night; a period that already has bills gets `SUPPLEMENTARY` charges on a bill of the
next `billSequence`. `supplementaryCauses` reads the cause from the person's current spell on the unit: `BEGAN_IN_PERIOD`
when the spell began after the period's first day on a unit that existed before that day (the months left,
`monthsLeftInPeriod`, the month it began whole), otherwise `BILLABLE_BEFORE_PERIOD`, the whole period. **Not built:**
the hold's release as a cause, and the clerk's correction on a preview of the run (there is no such preview yet).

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
name on the bill while none was typed. **Not built:** revenue reported by fee type (§11), and bills from before 0129 of
another notice of the same type are not seen (only a period's own legacy bills are).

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
  bill's due date for a notice, the notification for a supplementary or direct charge), ending at the close of the
  working day; a period ending on a holiday runs to the next working day. «متأخرة» is already read by the municipal
  day (BF-43, built: `isOverdueOn` and its SQL twin `overdueSql`; a due date is a calendar day stored at 00:00 UTC of
  it, never an instant).
- **How much.** 2% of the charge's **unpaid** amount for each month late, a part of a month counted whole. Never on
  the penalty itself.
- **How it is kept.** One `LATE_PENALTY` charge per overdue charge (`penaltyOfChargeId`), recomputed by a nightly job;
  it stops growing the night the charge is paid (frozen, never reduced afterwards).
- **Payment order** (S3): within a bill, a payment settles the fee first, then its penalty; across bills, the oldest
  due first.
- **Waivers.** Only by «شطب» with a decision (an amnesty by budget law is one decision over many charges).
- Only on a charge whose fee type says `lateFeeApplies`.

## 9. Due dates and days

A due date is a calendar day (BF-43). It stays a `TIMESTAMP(3)` holding 00:00 UTC of the day, read with
`calendarDayOf`; turning the column into `DATE` is a later contract change no ticket needs yet.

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

The release order (BF-72):

1. **BF-02's strict reader reaches `main` first**, in a release of its own, before any build that writes a new scope key.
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
| BF-02 | After a rollback, one notice whose scope this build cannot read fails the whole «إشعارات الرسوم» list, the duplicate-notice check of every similar new notice, and «فواتير تأثّرت بتصحيحات», since each reads every notice's scope through `scopeOf` | BF-73 (D3-494); blocks BF-24, BF-25, BF-26 |
| BF-2A | A holding no census unit backs that states «شاغرة» could never carry a «تأكيد الشغور», and so stayed out of every occupancy fee on the card's word | Decided by the user (2026-12-03) and built in BF-2A: held as unproven relief |
| BF-2A | Renewing a lapsed confirmation needed an end reason that is true of it (`RECORDED_IN_ERROR` and `NO_LONGER_VACANT` are not) | `RENEWED`, migration 0126, built in BF-2A |
| BF-62 | Billing every filing's cards (S8) would charge cards the file, the edit form and the census sync do not read | Decided by the user (2026-12-03): carry the cards forward on attach (§3.7); its own PR |
| BF-12 | A unit with charges cannot be deleted: `fee_charges.unitId` is RESTRICT, and the delete paths (`UnitsService.deleteUnit`, «حذف تصحيحي» and «دمج كدوبلكس» in `UnitCorrectionService`) do not ask first, so the delete fails on the foreign key rather than with a coded refusal | to file (`found-in-sprint`) |
| BF-12 | «دمج ملفين» moves the absorbed person's bills but not their charges (`fee_charges.liableCitizenId`), so a merged bill's charges name the absorbed file | to file (`found-in-sprint`) |
| BF-12 | A supplementary bill is due on the period's due date (`dueDateInCurrentPeriod`), so a charge raised late in the period may be overdue the day it is raised; art. 107's two months run from notification (§8) | to file (`found-in-sprint`) |
| BF-21 | The wizard hides «من يدفع» under FLAT and sends no states, so the payer for a FLAT notice aimed at a type comes from the fee type's bearer alone | **fixed in BF-77 (D3-660)**: the wizard asks it, and the server stored no states under FLAT until the same change |
| BF-29 | Revenue by fee type is not reported, and a period's bills from before 0129 of another notice of the same type are not seen by the once-per-type check | to file (`found-in-sprint`) |
| BF-61 | Stopping a notice emits no event the quality cache hears, so «إشعار متكرر على ملف مؤرشف أو مدموج» stays up to `QUALITY_CACHE_TTL_SECONDS` (180 s by default) after the notice is stopped | not filed: within BF-61's own finding, documented |
