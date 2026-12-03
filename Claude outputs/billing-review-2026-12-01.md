# Billing review, 2026-12-01: the citizen form, «إصدار رسم جديد», the bill model and «غرامة»

Checked against `develop@a0bfcec9` (the branch `feat/map-loading-news-gate-quality-tables`, 3 commits ahead, touches no
billing file). This is a read-only review: no code was changed and no production data was read. It builds on the
review of 2026-11-26 (`fee-form-review-2026-11-26.md`, still accurate after the cleanup sprint's service split) and the
billing audit of 2026-11-14 (`billing-cycle-audit-2026-11-14.md`). The Jira sprint built from it is
«MECH Sprint 5 – Billing», tickets labelled `billing-sprint`, ids `BF-xx`.

---

## 0. The answer in five lines

1. **The billing form needs a full rebuild of its structure and screens, not minimal changes.** Keep the engine's
   tested pieces (the payload builder, the bracket editor, the preview hook, the retry keys); rebuild the steps, the
   state model and the review.
2. **The engine needs a new atom, not a rewrite of its rules.** Today a bill is *one per person per notice per period*
   with the flats as JSON text inside it. It becomes **a charge on one unit for one fee and one period, naming who owes
   it**; the citizen's bill groups his charges. Your instinct was right about the *object*; the *debtor* stays a person.
3. **The two forms do not match today.** The citizen card records a base unit type only, the bill can target only 7
   hard-coded bases, and a type the manager adds is invisible to both. Fixed end to end.
4. **«غرامة» is two things**: the statutory late penalty (Law 60/1988 art. 109, 2% a month on the unpaid fee) and a
   violation fine (a «محضر ضبط» or a decision). Both are planned, each handled differently from a fee.
5. **All 16 decisions are taken** (section 4); nothing in the sprint waits on you except the questions the spec
   ticket (BF-01) must put to you, listed in section 6.

---

## 1. The citizen register form: what comes in, and whether a bill can use it

The form (GOD-22 split: `components/admin/citizen-form/`, `components/citizen/property-card.tsx`,
`lib/citizen-form-*.ts`) is structurally sound after Abed's split and well netted (render fingerprints, DOM tests).
What matters here is the data it writes and whether billing can reach it.

| Data the form/census records | Where | Can a bill target it today? | After the sprint |
|---|---|---|---|
| Kind of file (أسرة، غير مقيم، تركة، جهة/وقف) | `users.residence` | Yes («نوع الإقامة») | unchanged |
| Property type (مبنى، منزل، أرض، خيمة) | card | Yes, mixed into one list with unit types | own row, built property ticked by default |
| **Unit type** | card + card line: **base only**; census unit: base + `unitTypeId` | **Only the 7 bases**, hard-coded; a mosque is «مكتب» | the real type list, on cards too (BF-22, BF-23, BF-24) |
| Capacity (مالك، مستأجر، شاغل بتسامح) | card `occupancyType` | Indirectly (bearer + state boxes) | the payer table (BF-20) |
| «حالة الوحدة» (6 states) | card / census unit, settled by `settleUnitStatus` | Yes, edited twice on two steps | one control |
| Area, levels (duplex) | card / census unit | Used by the bases | unchanged |
| أسهم | **LAND card only**; a co-owned **HOUSE asks none** | Used for the split | HOUSE asks أسهم (BF-23) |
| Exemption, habitability | census unit | Applied | unchanged |
| Zone / sector, رقم العقار | parcel → zone (`zones.parcelNumbers`) | **No** | place filters (BF-26) |
| Building type («أنواع المباني») | census building | No | not this sprint (no decision needed yet) |

Findings on the citizen form:

- **R1. Card types are bases only.** `property-card.tsx` and the card's unit lines choose from `BUILDING_UNIT_TYPES`
  (bases); only the census matrix sets `units.unitTypeId`. A unit known only from a card (an unsurveyed building, a
  flat typed by hand, a house with no census structure) can never be a مسجد or a مدرسة, so no type filter sees it.
- **R2. A co-owned house has no أسهم field** (`PROPERTY_FIELD_MAP.HOUSE` lacks `shares`; LAND has it). Billing then
  bills the house whole on every owner's card (audit finding 8c).
- **R3. Heavy inline copy.** `property-card.tsx` (1,931 lines) still writes most labels as
  `locale === 'en' ? … : …`. Not a billing bug; a TXT rule debt that the touched lines (BF-23) convert.

## 2. The billing form («إصدار رسم جديد»)

Route `fees/new` → `IssueFeeForm` (828 lines) with `lib/fee-notice-draft.ts`, `fees/notice-scope.tsx`,
`fees/notice-review.tsx`, `fees/notice-preview.tsx`. Steps: التفاصيل → (جدول الفئات) → النطاق → المراجعة.

- **R4. One value, two controls.** «الوحدات المشمولة» (details step) and «حالة الوحدة» (scope step) both write
  `unitStates`; the first even says «اختيار مخصّص من حالة الوحدة في خطوة النطاق». A DRY violation inside the form.
- **R5. Who pays is explained one step late.** «الرسم مترتّب على» is two bare cards (titles only, decision of
  2026-10-27); what it means appears only under each state box on the next step.
- **R6. The type list is hard-coded and of two depths.** `FEE_TARGET_CATEGORY`: 4 property types and 7 base unit
  types in one list, «الكل» meaning everyone. Ticking «مكاتب» bills every mosque, school, bank and police station
  (the 27 default types sit on bases, 0110). A type the manager adds never appears.
- **R7. One person cannot be narrowed.** `refineFeeNotice` refuses a category with `INDIVIDUAL_CITIZEN`, so «مواطن
  محدّد» bills everything the person holds.
- **R8. Two doors for billing one person.** The wizard's «مواطن محدّد» and the «تكليف مباشر» dialog
  (`charge-citizen-dialog.tsx`), with different money inputs (`Input` + `formatLbp` vs `CurrencyInput` +
  `formatTypedAmount`). Abed's open #279 moves the dialog's state to `use-direct-charge.ts`; the duplication remains.
- **R9. The review shows counts, not where things go.** The preview names nobody billed and breaks nothing down (by
  payer, type, state, place); «فواتير المواطنين» counts own bills only; «غير محتسبة بحسب المكلَّف» sums
  (person, unit) pairs, not flats (E6 of 2026-11-26).
- **R10. A help line contradicts the code.** `fees.scope.categories.tieredHint` says a unit of a type the bracket
  table does not price puts its holder in «تعذّر احتساب رسمهم»; under D11 it is outside the notice, counted, not
  charged. Live today (BF-35, a quick fix).
- **R11. Free-text fee names.** «نوع الرسم / الفاتورة» is any title typed before or new: no legal basis, no default
  bearer, no revenue article, and two notices of one fee can bill one unit twice.
- **R12. No mounted test of the wizard.** 46 unit tests on the draft, none mounting the form (the citizen form and the
  building editor have DOM tests and render fingerprints).
- **R13. Abed's PAGE-11 stack is open on the same files** (#279 → #280 → #281 → #283: `issue-fee-form.tsx`,
  `notice-preview.tsx`, the bracket editor split, `use-direct-charge.ts`). It merges first (BF-00).

**Verdict: full rebuild of the wizard's structure and screens.** A single «إصدار مطالبة» flow with three kinds (رسم،
تكليف مباشر، غرامة), steps derived from the kind and the basis, one draft model, one money input, the payer table, the
dynamic type list, place filters, one-person filters, and a review that shows who pays what for which unit. Kept: the
bracket editor, the payload/preview plumbing, `CitizenPicker`, `FormSection`, retry keys, the leave guard.

## 3. The engine, and the bill model

What is sound (traced 2026-11-14 and still true): settlement, retry keys, reversal, cancellation, custody, treasury.
What is not:

- **R14. The bill is the wrong atom.** `citizen_payments` is unique on (citizen, notice, period); the units are JSON
  lines in `assessment`. Only TIERED shared bills are per unit, so two models coexist. Consequences:
  - a unit sold or re-let mid-period is billed again to the newcomer under PER_UNIT / PER_AREA / FLAT (finding 2);
  - a part-payment cannot be traced to a flat;
  - a correction on one flat can only cancel the person's whole bill (finding 4);
  - **new bug, found by reading:** «المستحق على عقار» splits a person's bill across parcels by an estimate
    (`parcelShareOf`, [parcel-dues.ts:13](../apps/backend/src/application/features/fees/parcel-dues.ts)): unit count or
    area × share. A TIERED line stores no amount, so a 2,000,000 flat and a 500,000 shop on two parcels show 1,250,000
    each; a duplex's roof factor is ignored. «براءة ذمة» would rest on this. No live effect: production holds no bills.
- **R15. Unit types are invisible to billing.** `holdingsOf` reads no `unitTypeId` in any of its reads.
- **R16. FLAT aimed at a type ignores who pays** (owner and tenant both pay; a holder with no matching unit pays,
  `flatCategoryCharge`, findings 3b/3c).
- **R17. Vacancy is the owner's word and never lapses** (finding 5).
- **R18. Still open from the audit:** 1 (no top-up), 6 (TIERED co-owner billed whole), 7 (unit counted twice via two
  cards), 8 (whole + split, two tenants, co-owned land/house), 9 (a house never reads its census unit's area/type),
  10 (a second filing hides earlier cards), 12 (land and tents counted as units), 14 (co-owner parts don't sum),
  15 (area 0 priced), 16 («متأخرة» a day early: a blocker for any late penalty), 17, 20, 21. Fixed since: 11, 13, 18, 19.
- **R19. `feeNoticeScopeSchema` is not strict**, so a rollback drops any new scope key and bills the notice unfiltered.

## 4. Decisions taken today (all recommended options)

| # | Question | Decision |
|---|---|---|
| D1 | Unit types on the bill | The real types (one box per type; «مكتب» = offices only; old notices keep the wide meaning) |
| D2 | Card unit types | The citizen card picks from the same list (migration: `unitTypeId` on cards and lines) |
| D3 | Who pays | One payer table on «على من»: each state with its payer, presets (الشاغل الفعلي، المالك، المستأجرون فقط، الشاغلون بتسامح فقط، الوحدات الشاغرة); replaces the three controls |
| D4 | One person | Same filters + pick his units; «تكليف مباشر» and «غرامة» become kinds of one «إصدار مطالبة» flow |
| D5 | FLAT by type | Once per person who bears ≥1 in-scope unit; nobody with no match; co-owners each once (2026-10-08 stands) |
| D6 | Fee names | A managed catalogue «أنواع الرسوم» (legal basis, default bearer/basis, art. 109 flag, revenue article); once per unit per fee type per period |
| D7 | Mid-period | Once per unit everywhere, plus a supplementary charge for a unit first billable later in the period (newly registered or surveyed, released from a hold); a new holder of a unit already charged is never charged again (D14) |
| D8 | Vacancy | Proof («تأكيد الشغور») required, else held for review; lapses 31 December |
| D9 | غرامة kinds | Both: violation fines first, then the art. 109 late penalty |
| D10 | Late penalty | A linked penalty charge kept by a nightly job: 2% × unpaid × months late, from due + 2 months, never compounded, frozen when paid, waived only by «شطب» |
| D11 | Violation fines | Reference required, manager approves, optional property link (blocks «براءة ذمة»), own revenue line, never penalised, cancelled with a reason |
| D12 | Place | Sectors (map zones) and a list of أرقام عقارات as filters |
| D13 | Bill model | **Unit charges, person owes**; the bill groups a person's charges; payments settle charges. No backfill: production has no bills (re-counted before release) |
| D14 | Mid-year change | **Revised the same day, on the municipality's practice** (the first answer was «by month»): a periodic fee («مسقفات» and the like) falls on the unit **once per period**, charged to whoever holds it when it falls (the day the period is billed). No pro-rata. A sale or a new tenant cuts nothing: if the period is paid, the newcomer owes nothing for it; if not, the charge stays on the unit |
| D15 | Clearance | A unit's unpaid charges block its «براءة ذمة» whoever was charged: the seller asking for a clearance pays them first. A buyer who skipped the clearance finds them on his file when he registers the unit («ديون على الوحدة من مالك سابق»). The charge keeps the person it was raised on; whoever pays is recorded as the payer |
| D16 | Co-owners | Parts under every basis (equal / أسهم / responsible owner), TIERED included: **reverses D5 of 2026-10-23** |

## 5. «غرامة»: what municipalities do (sources at the end)

- **Late-payment penalty, Law 60/1988 art. 109.** On amounts not paid within the art. 107 deadline (two months after
  the assessment rolls are put into collection), 2% for each month of delay, a part of a month counted as a full month,
  on the unpaid fee only (the penalty is not itself penalised). The municipality is bound to collect it with the fee.
  Budget laws have reduced it before (2004 budget law art. 42: 90% off penalties up to 31/12/2003). Beirut applied 2% a
  month from 1/4/2022. So it is computed, not typed, and it follows a fee type.
- **Violation fine.** The municipal police (ضابطة عدلية, decree-law 118/1977 art. 74) write a «محضر ضبط»; violations
  go to the competent court or are settled under a decision (building-violation settlement, where the fine and fees are a
  privileged debt on the property). So a fine is one-off, carries a reference, is decided rather than computed, may tie
  to a property, and is reported apart from fees.
- **Not confirmed:** the text of the non-declaration penalty and art. 14; the three primary pages refused automated
  reads. BF-01 must quote the official text (DGLAC PDF of Law 60/1988) before the penalty is built.

## 6. What the spec (BF-01) must put to you before the code

- **S1, S2 (a prepaid year then a sale; the month of a change): answered by D14 as revised** — the period is charged
  once to the holder when it falls; nothing is refunded or cut on a sale.
- **S3. Payment order.** A payment on a bill with a charge and its penalty: principal first (stops the penalty) or
  penalty first?
- **S4. A fine's number book.** Its own («FIN-») or «INV-»?
- **S5. Fee type and frequency.** One frequency per fee type (so «once per period» is well defined), and «specific
  before general»: a notice on «مدرسة» issued after a town-wide notice of the same fee type finds the schools already
  charged.
- **S6. Units with no census row** (land, tents, unsurveyed buildings, houses with no structure): charged by the card
  (`propertyEntryId`) as their key, or a census unit required first.
- **S7. Credit notes** (audit finding 4): a correction or an accepted appeal that lowers a paid charge needs a credit;
  where it lives (D14 as revised no longer needs one for sales).
- **S9. Law and practice.** Law 60/1988 art. 11 ties the rental-value fee to actual occupancy; the municipality's
  practice (D14) charges the unit once per period to its holder at the time. The spec records the practice as the rule
  and the article as the reason vacancy relief exists (D8), and the municipality's legal adviser confirms it.
- **S8. A second filing (finding 10)**: bill every current card of every registration, or keep «latest registration».

## 7. The plan

40 tickets in 6 epics, every one assigned to Hashem, each with *Blocked by* / *Blocks* in its text and as Jira links,
and each ending with the sweep rule: anything found outside the ticket becomes a new ticket in the sprint (label
`found-in-sprint`), never a silent fix.

1. **Foundation**: BF-00 gate (Abed's PAGE-11 stack), BF-01 decisions + spec, BF-02 strict scope reader (ships first),
   BF-03 billing scenario harness.
2. **Unit charges**: BF-10 migration, BF-11 charge planner, BF-12 issue/preview/run write charges, BF-13 payments
   settle charges, BF-14 every reader reads charges (+ exact clearance), BF-15 contract (retire shared bills and JSON
   readers).
3. **Targeting and the data match**: BF-20 payer table, BF-21 FLAT once per payer, BF-22/23 unit types on cards,
   BF-24 billing targets real types, BF-25 one-person filters, BF-26 place filters, BF-27/28/29 fee-type catalogue,
   BF-2A vacancy proof.
4. **The form**: BF-30 shell and one draft model, BF-31 «الرسم», BF-32 «على من», BF-33 preview v2 (server),
   BF-34 «المراجعة», BF-35 the wrong help line (quick fix), BF-36 UX/a11y pass and nets.
5. **غرامات**: BF-40 migration, BF-41 violation fines, BF-42 late penalty engine, BF-43 «متأخرة» day fix, BF-44 the
   penalty on every screen.
6. **Correctness and release**: BF-60 two tenants in one flat, BF-61 area 0 and archived individual notices, BF-62
   second filing (decision), BF-63 the rules doc, BF-70 full regression matrix, BF-71 staging walk and production
   pre-flight counts, BF-72 release plan and docs.

### Jira (created 2026-12-01: sprint 346 «MECH Sprint 5 – Billing: unit charges, «إصدار مطالبة» and fines», board 34)

Epics: Foundation D3-448 · Unit charges D3-449 · Targeting D3-450 · The form D3-451 · غرامات D3-452 · Correctness
and release D3-453. 86 «Blocks» links; every ticket assigned to Hashem.

| BF | Key | BF | Key | BF | Key | BF | Key |
|---|---|---|---|---|---|---|---|
| 00 | D3-454 | 14 | D3-462 | 26 | D3-470 | 36 | D3-481 |
| 01 | D3-455 | 15 | D3-463 | 27 | D3-471 | 40 | D3-482 |
| 02 | D3-456 | 20 | D3-464 | 28 | D3-472 | 41 | D3-483 |
| 03 | D3-457 | 21 | D3-465 | 29 | D3-473 | 42 | D3-484 |
| 10 | D3-458 | 22 | D3-466 | 2A | D3-474 | 43 | D3-485 |
| 11 | D3-459 | 23 | D3-467 | 30 | D3-475 | 44 | D3-486 |
| 12 | D3-460 | 24 | D3-468 | 31–34 | D3-476…479 | 60–63 | D3-487…490 |
| 13 | D3-461 | 25 | D3-469 | 35 | D3-480 | 70–72 | D3-491…493 |

Startable today, blocked by nothing: BF-00, BF-01, BF-02, BF-35, BF-43, BF-61.

## Sources

- Law 60/1988, «الرسوم والعلاوات البلدية» (DGLAC PDF): https://www.dglac.gov.lb/documents/20124/38882/%D8%A7%D9%84%D8%B1%D8%B3%D9%88%D9%85%20%D9%88%D8%A7%D9%84%D8%B9%D9%84%D8%A7%D9%88%D8%A7%D8%AA%20%D8%A7%D9%84%D8%A8%D9%84%D8%AF%D9%8A%D8%A9.pdf/9bd7746d-688b-5990-e58b-ac6449156eee?t=1721408317915
- Lebanese University legal informatics, the law's page: http://www.legallaw.ul.edu.lb/LawView.aspx?LawID=244384
- Union of Dahieh municipalities, FAQ (art. 109, two months, 2004 budget law art. 42): https://dahiehmunicipalities.gov.lb/faqs
- CHAB municipalities FAQ, «الفصل الثاني: الغرامات»: http://www.chab.gov.lb/faq.aspx?catid=17
- Beirut municipality 2022 circular (2% a month from 1/4/2022): https://www.lebanese-forces.com/2022/01/26/beirut-857/
- amalbaladi.org.lb, «أربعون سؤالاً وجواباً عن القيمة التأجيرية»: https://amalbaladi.org.lb/static/uploads/files/PDF%20%26%20WORD/%D9%83%D8%AA%D8%A7%D8%A8%20%D8%A3%D8%B1%D8%A8%D8%B9%D9%88%D9%86%20%D8%B3%D8%A4%D8%A7%D9%84%20%D9%88%20%D8%AC%D9%88%D8%A7%D8%A8%D8%A7%20%D8%B9%D9%86%20%D8%A7%D9%84%D9%82%D9%8A%D9%85%D8%A9%20%D8%A7%D9%84%D8%AA%D8%A3%D8%AC%D9%8A%D8%B1%D9%8A%D8%A9.pdf
- Decree-law 118/1977 (municipalities), DGLAC: https://www.dglac.gov.lb/documents/20124/38882/%D9%85%D8%B1%D8%B3%D9%88%D9%85%20%D8%A7%D8%B4%D8%AA%D8%B1%D8%A7%D8%B9%D9%8A%20%D8%B1%D9%82%D9%85%20118.pdf/124fbe4a-47fb-7bc2-0e99-88ca47c5908b?t=1721406079485
- Municipal police regulation, DGLAC: https://www.dglac.gov.lb/documents/20124/38867/MP+SOP.pdf/3072d565-21b4-e19f-b10e-d897ce7f19b4?t=1679319195832
