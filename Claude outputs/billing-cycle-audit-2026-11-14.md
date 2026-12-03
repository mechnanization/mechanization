# Billing and fee cycle: business-logic audit

**Date:** 2026-11-14 · **Code:** `develop@e9e79ffe` · **Scope:** rules and arithmetic, not security.

## How this was done, and what it does not cover

- **Read in full:** `fees.service.ts` (5,628 lines), `tiered-area.ts`, `one-off-bill.ts`, `bill-corrections.ts`,
  `correction-bills.service.ts`, `shared-bill-view.ts`, `live-collector.ts`, `payment-ledger.service.ts`,
  `payment-settlement.service.ts`, `owner-billing.ts`, `owner-billing.service.ts`, `owner-billing.plan.ts`,
  `habitability.ts`, `fee-exemption.service.ts`, `treasury-ledger.service.ts`, `treasury.plan.ts`,
  `expenses.plan.ts`, and the shared `owner-share.ts`, `unit-levels.ts`, `damage-rule.ts`, `fee.schema.ts`.
  Also read, because the engine depends on them: `billable-unit.ts`, `unit-status.ts`, `unit-status-rule.ts`,
  `payment-settlement.schema.ts` (`planBulkSettlement`), `recurring-billing.job.ts`, the collector handover in
  `transfers.service.ts`, and the bill-moving parts of `citizen-merge.service.ts` and `registration.repository.ts`.
- **Docs:** the tiered-fees specification and `municipal-tax-assessment-rules.md` in full; `apps/backend/CLAUDE.md`
  in full. `docs/finance.md` by its headings only: the treasury analysis below comes from the code.
- **Tests:** the names and scenarios of every listed suite, not their bodies.
- **Run:** eight probes of the real assessment functions, from a scratch file outside the repository. Findings 6, 7, 8,
  9, 14, 15, 16 and part of 3 are confirmed by them; the figures quoted are their output.
- **Not done:** no production or staging data was read, so nothing here says a wrong bill exists today, only that the
  code would raise one. The database integration suites were not run. The Whish gateway is paused and was read, not
  exercised. Nothing in the repository was changed.

Three statements in the brief do not match the code, and the analysis follows the code:

- The damage levels are `TOTAL_COLLAPSE`, `UNSAFE_EVACUATE`, `RESTRICTED_USE`, `SAFE_MINOR_DAMAGE`, `NOT_AFFECTED`,
  `UNCLASSIFIED`. There is no `DESTROYED` or `MAJOR_DAMAGE`. A unit is uninhabitable when its current reading answers
  «غير صالحة للسكن», or carries no answer at one of the first two levels.
- The nightly job bills the period that contains "now", not the next one.
- A FLAT amount is never multiplied by a co-owner's share.

---

## Executive summary

The half of the cycle that handles money is sound. Settlement, the retry keys, reversal, cancellation, the collector's
custody and the treasury postings were traced path by path and no way was found to take money twice, lose a payment,
credit the wrong wallet or leave a wallet below zero; each of those paths is also covered by a concurrency or refusal
test. The weaknesses are all in assessment, in three places. First, the rule "a period's bill stands" is enforced per
citizen for every basis and per unit only for `TIERED_AREA`, so under the other bases a unit can be charged twice in one
period when its holder changes, and under every basis a citizen who already holds a bill is never charged for what they
gain later in the period while a citizen with no bill is. Second, a FLAT fee aimed at a category is charged in full to
every co-owner, to the owner and the tenant of one shop alike, and to a person whose current record holds nothing of
that category. Third, three controls the written assessment rules require are absent: proof and annual renewal of a
vacancy, a way for an accepted appeal to change a bill, and any view of `TIERED_AREA` or paid bills that a correction
made wrong. None of this is systemic in the sense of corrupting the ledger; it is systemic in that the non-tiered bases
and the period boundary were not brought up to the standard `TIERED_AREA` now holds.

No finding is rated Critical. That rating needs evidence from production data, which this audit did not read.

---

## Findings

| # | Severity | Area | Finding | File:Lines | Financial impact |
|---|---|---|---|---|---|
| 1 | High | C, A9 | **A citizen's bill for a period is never added to.** Bills are inserted with `skipDuplicates` on (citizen, notice, period), so a citizen billed on the 1st is not charged, in that period, for a unit surveyed or acquired later, a unit released from review, a unit re-inspected as habitable, or a unit whose missing area was filled in. A citizen with no bill yet is charged for exactly those things on the next night's run. The comment that a held period "is not charged by any later run" is therefore true only for people who hold something else. Nothing lists what went unbilled. | `fees.service.ts` 2135–2159, 2517–2538, 656–661 | One unit's fee per affected unit per period, lost. Under an `ANNUALLY` notice issued while the census is still running, every unit recorded after issue for an already-billed holder is unbilled for the year. Two citizens in the same position pay different amounts. |
| 2 | High | C1, C3, B5 | **Under PER_UNIT, PER_AREA and FLAT, one unit can be charged twice in the same period.** Decision D8 (a unit already billed in the period is billed to nobody again) is implemented only for `TIERED_AREA`. For the other bases the only guard is per citizen, so when a tenant leaves and another registers, or a flat is sold to someone with no bill yet, the old holder's bill stands and the new holder is billed in full for the same period. Lines under these bases do not record the unit's id, so the run cannot tell. | `fees.service.ts` 2517–2526, 2209–2232; `tiered-area.ts` 123–179 | The unit's whole fee collected twice for that period. Under an annual notice a sale in March bills the buyer a full year on top of the seller's full year. |
| 3 | High | A1, B | **A FLAT fee aimed at a category overcharges in three ways.** (a) Every co-owner pays the whole amount under «بالتساوي» and «حسب الأسهم»: four brothers with one shop pay four times (a recorded decision of 2026-10-08, and tested as intended). (b) The bearer rule is not applied, so the owner and the tenant of one shop each pay it. (c) Targeting is a superset of the assessment, and a target with no matching unit is charged anyway: the query looks at every registration and at a card line's own type, while the assessment reads the newest registration and prefers the census unit's type. | `fees.service.ts` 920–965 (939–941), 2881–2897, 2782–2829 (2826); `billable-unit.ts` 342–353 | (a) N times the fee on a unit with N owners. (b) Twice on every let unit. (c) The full amount on someone who holds none of the category. The written rules say one unit, one fee. |
| 4 | High | E4, A7 | **A correction never reaches a bill, and two kinds of bill are not even listed.** «فواتير تأثّرت بتصحيحات» only flags; it reads open bills only and leaves out every `TIERED_AREA` bill. So a granted exemption, a merge, a unit deleted as recorded in error or an accepted appeal on the area changes nothing on a tiered bill and nothing on a bill already paid, and nobody is told. The only remedy is «إلغاء الفاتورة» (refused once money is on the bill) followed by a hand-raised one-off charge, because the notice cannot bill that citizen again in the period. There is no credit. | `correction-bills.service.ts` 25, 288–332 (307–312); `fees.service.ts` 101–109, 2203–2208 | A citizen who was overbilled keeps the wrong amount, or has paid it with no refund flagged. `TIERED_AREA` is the basis released on 2026-10-28, so the newest bills are the ones with no check. |
| 5 | High | A5, A6 | **Vacancy relief needs no proof and never lapses.** An owner's own answer «شاغرة» or «قيد الإنجاز» takes the unit out of every occupancy fee by default. The review rule raises a conflict for «مؤجرة» with no tenant but not for «شاغرة» with no «تأكيد الشغور», and nothing ends a vacancy at the year's end. The assessment rules require a declaration checked by the municipal police and yearly renewal. | `fee.schema.ts` 254–270; `unit-status-rule.ts` 57–59, 104–132; `billable-unit.ts` 342–353; `docs/municipal-tax-assessment-rules.md` 58, 67 | The occupancy fees on every unit declared empty, for as long as nobody changes the status. The incentive to declare is direct. |
| 6 | Medium | B4 | **Under `TIERED_AREA` a co-owner can be billed the whole bracket alone.** A unit becomes a shared bill only when two or more citizens *in the run* are priced for it. A notice to one named citizen, a notice filtered by «نوع الإقامة», or a co-owner whose own file does not claim the flat leaves one person holding it, and they get an ordinary bill for the full amount with no other debtor. Under PER_UNIT the same person pays 1/N, because the split reads every owner. Probe: three owners in the run give one shared bill with three debtors; one in the run gives an own bill of 1,000,000. | `tiered-area.ts` 285–311; `fees.service.ts` 1709–1713, 2720–2722 | One owner liable for 100% of a unit they own a part of. |
| 7 | Medium | A2, A3 | **PER_UNIT and PER_AREA count a unit twice when it reaches one citizen on two cards.** `priceTieredUnits` removes the duplicate by unit id; the other two bases do not. By the code it can arise with two cards on one building, one itemising the flat and one itemising nothing: the second takes the citizen's whole occupancy list, the flat included. The probe used two cards that both itemise the flat: 2,000,000 and 160 m² against 1,000,000 under the bracket basis. | `fees.service.ts` 625–627, 838–854, 1192–1219; `tiered-area.ts` 132–136 | Double the fee on that unit for that citizen. |
| 8 | Medium | B, A5 | **The division between holders exists only for census OWNER spells.** Three cases bill one unit in full more than once under PER_UNIT and PER_AREA: (a) a file whose card claims a flat the census does not record them owning is billed whole, on top of the recorded owners' full split (probe: `WHOLE` beside two halves, so 200%); (b) two tenants registered in one flat each pay in full, and the review rule does not treat that as a conflict; (c) a co-owned property with no census unit (land, an unlinked house) is billed whole on each owner's card. | `owner-share.ts` 128–132; `fees.service.ts` 3170–3180; `unit-status-rule.ts` 98–102; `tiered-area.ts` 280–283 | The unit's fee collected more than once, by as many holders as claim it. |
| 9 | Medium | A4, A2 | **A «منزل» card is priced from the card, never from its census unit.** The read of a house's one unit takes its id, code, status, exemption and levels but not its area or type, so the bracket and the area fee use the card's own figure. An area corrected on the unit after an appeal does not reach the next bill; two co-owners' cards with different areas become a bracket conflict and the house is billed to nobody; and a two-storey house whose card has no unit type weighs one roof instead of two (probe: 1,000,000 against 2,000,000). | `fees.service.ts` 3106–3131 (3123), 3251–3280; `billable-unit.ts` 423–437; `unit-levels.ts` 116–127 | The wrong bracket, in either direction, on the commonest dwelling in the register; or no bill. |
| 10 | Medium | A | **A second filing attached to an existing file replaces what billing reads.** A filing whose document number belongs to the same person is added to their file and becomes the newest registration; billing reads the newest registration's cards alone. Cards on the earlier filing stay open and are billed by no rate-based notice, while a FLAT category notice still targets their holder. Today the path is reached by filings that carry a document number. | `registration.repository.ts` 180–185, 264–265, 314; `fees.service.ts` 2975–2977, 2826 | The fees on every property the newer filing did not restate. |
| 11 | Medium | F1 | **Two people issuing the same notice bill the town twice.** The retry key protects one press of «إصدار». Two issuers, or one issuer in two tabs, carry two keys, create two notices and raise two full sets of bills. Nothing warns that an active notice with the same title, basis, target and period exists. | `fees.service.ts` 1842–1845, 1940–1945, 2244–2291 | Every targeted citizen billed twice until a manager cancels one notice by period; bills already paid stay. |
| 12 | Medium | A2, A3 | **A per-unit or per-area notice to all citizens charges land and tents as units.** With no category, every card counts: a plot is one unit and its whole area. Decision D11 keeps them out of a bracket notice on the ground that the rental-value fee falls on built property; the other bases have no such rule. The preview shows the total, which is the only guard. | `fees.service.ts` 280–285, 625–627; `billable-unit.ts` 423–437 | A cleaning fee per m² multiplied by an agricultural plot's area. |
| 13 | Low | B3 | **«مالك مسؤول» can leave a unit billed to nobody.** The check that the responsible owner's own file claims the flat runs when the choice is saved. If their file later stops claiming it while their OWNER spell stays (finding 10 is one way), the others still pay nothing and they are not billed. «ملاحظات الجودة» warns only when the spell itself has gone. | `owner-billing.service.ts` 92, 157–171; `owner-share.ts` 113–139 | The unit's whole fee, each period, until someone notices. |
| 14 | Low | B1 | **Under PER_UNIT the parts of a co-owned unit do not add up to the whole.** The unit count is rounded to four decimals before it is multiplied by the rate. At 30,000,000 a unit: three owners pay 29,997,000 in total, six pay 30,006,000, seven pay 30,009,000, and 100 of 2,400 أسهم pays 1,251,000 for 1,250,000. PER_AREA is exact. `apps/backend/CLAUDE.md` says the difference is under a pound per owner. | `fees.service.ts` 838–854 | Up to rate ÷ 20,000 per owner, either way. Small, but the stated guarantee is false. |
| 15 | Low | A4, F5 | **An area of exactly 0 is priced, not refused.** A null area is unassessable; 0 falls in the first bracket of a scale that starts at 0, and is free under PER_AREA. The forms refuse 0, so only an import or a data repair can store it. | `fee.schema.ts` 680–699; `fees.service.ts` 796 | The lowest bracket, or nothing, on a unit nobody measured. |
| 16 | Low | C4 | **«متأخرة» starts a day early, and a bill due on the 1st is born overdue.** A due date is stored at 00:00 UTC and compared with the clock, so a bill reads overdue from 02:00 or 03:00 Beirut time on its due day. The run raises a period's bills at 02:00 UTC on the 1st, after that instant. There is no late penalty, so this is a label. | `fees.service.ts` 3345–3346, 3944–3945, 1248–1256; `recurring-billing.job.ts` 48 | None today. It becomes a wrong charge the day a penalty is added. |
| 17 | Low | C2 | **A recurring notice for one named citizen fails every night once their file is archived.** The target check throws, the run records FAILED, and the log reports a billing failure for what is the correct outcome. A merge is handled: it re-points the notice to the file that stays. | `fees.service.ts` 2381–2387, 3754–3771 | None. A false alarm that hides real ones. |
| 18 | Low | D7, D8 | **A single counter payment carries no expected figure, and its retry key is optional.** The rate is read under lock when the payment commits, which is right, but nothing compares the credit or the change with what the clerk saw; a rate changed in between gives a different change than was handed over. The settlement of several bills has this check. The key does not bind the payer of a shared bill or the date. | `fees.service.ts` 4902–4935; `fee.schema.ts` 1343; `payment-ledger.service.ts` 901–927 | A drawer difference of the rate change times the notes, once. |
| 19 | Low | D1 | **Change at the counter is an exchange with no review.** A large foreign note against a small bill hands back the difference in ليرة at the official rate, bounded only by what the safe holds. The exchange module's large-amount review does not apply. | `payment-ledger.service.ts` 302–322; `fees.service.ts` 5560–5578 | No loss at the official rate. A control gap. |
| 20 | Low | F3 | **A merge leaves a colliding bill on the file folded away, and a run can bill a file archived seconds earlier.** When both files hold a bill for one notice and period, the absorbed file's stays there: open, absent from the surviving file's list, still in the unpaid totals. The merge preview names it. Separately, targets are resolved before the write and not re-checked, so a FLAT notice to everyone can bill a file archived mid-run. | `citizen-merge.service.ts` 932–947, 1104–1108; `fees.service.ts` 2869–2879 | One stray bill per collision. |
| 21 | Low | — | **`docs/municipal-tax-assessment-rules.md` no longer describes the engine.** It says a co-owned bracket fee is split into N bills (D5 raises one shared bill); that an accepted appeal updates the bill (it does not); that change is rounded to a banknote (D2 drops it); that damage suspends the occupancy fees (the engine exempts owner-borne fees too, by the decision of 2026-10-07); and it names damage levels that do not exist. | `docs/municipal-tax-assessment-rules.md` 103–111, 117–119, 132–135, 245 | The owner-borne exemption is revenue the written rule would collect. The rest misleads whoever reads the rules as the contract. |

---

## Detailed analysis

### A. Assessment

1. **FLAT.** To all citizens it is one charge per open person file per period, whatever they hold, including nothing;
   estates and institutions are left out (2733–2752). It is never multiplied by a share. To a category it is one charge
   per holder, let off only when every matching unit is exempt, uninhabitable, or paid by a responsible co-owner
   (920–965). Correct as decided, with the three overcharges of finding 3.
2. **PER_UNIT.** Units are counted once per card line, not once per unit (finding 7). The share multiplies each unit and
   the roof weight multiplies with it: a duplex flat at the municipality's factor, a house at one roof per storey. A
   level count with no factor refuses the citizen's whole bill rather than guessing (818–833). Correct, apart from
   findings 7, 9 and 14.
3. **PER_AREA.** The area is the census unit's where it has one and the card's otherwise, field by field, times the
   owner's share; a charged unit with no area refuses the bill and an uncharged one does not (787–805, 838). Correct,
   apart from findings 7, 9, 12 and 15.
4. **TIERED_AREA.** The bracket is matched on the unit's own type and level count, floor included and ceiling excluded,
   so a boundary area lands in the upper bracket (confirmed). A null area, or a level count or area no bracket covers,
   withholds the citizen's own bill and names them; a type the table never names is counted and not charged. Correct,
   apart from findings 9 and 15.
5. **Bearer.** Owner-borne: every unit on an owner's card in any state, nothing on a tenant's. Occupant-borne: a
   tenant's or free occupant's own card always; an owner's unit unless someone else is recorded inside. A unit with no
   status is charged as owner-occupied. Correct. Vacancy is decided by the scope filter before this (finding 5).
6. **Scope.** Absent fields fall back to the bearer's own statuses, every kind of file and the one stored category. The
   order is exemption, review hold, habitability, scope, bearer (635–704), as specified. Correct.
7. **Exemptions.** An exempt unit is removed first under every rate basis and counted. Granting one is traced as a
   correction and lifting one runs forward only. The catch is finding 4: tiered and paid bills are not listed.
8. **Uninhabitable.** The current reading is the latest of the unit's own and its building's, so a building reading
   covers every unit until a unit is read on its own. Such a unit is charged nothing under either bearer. A home with
   no census unit can never be read, so it is always charged.
9. **Under review.** Held for occupancy fees only, before the bearer rule, and counted. Whether the held period is ever
   charged depends on whether the citizen holds another bill (finding 1).
10. **Archived files.** Never targeted, and refused when named. Their part of a co-owned unit falls to the open files:
    the equal split shrinks, the أسهم sum shrinks, and an archived responsible owner falls back to the equal split.
    Correct and tested.

### B. Co-owner billing

1. **Equal.** Exact to under a pound per owner under PER_AREA. Under PER_UNIT see finding 14.
2. **By shares.** Each owner's أسهم over the sum of all owners', not over 2,400. One owner with none recorded, or with
   0, makes every co-owner's bill unassessable, and that withholds each one's whole bill, their other units included.
   A sum short of 2,400 is billed and reported in «ملاحظات الجودة».
3. **Responsible owner.** Pays the whole; the others pay nothing and the unit is counted on their bills. Archived or no
   longer an owner: equal split at read time. The gap is finding 13.
4. **Shared bills.** The split is correct for the citizens it is given: one bill, every holder a debtor, a single holder
   keeps an ordinary bill, records that disagree on the bracket bill nobody and are reported. Exemption is the unit's,
   so "some owners exempt" cannot arise. The gap is who it is given (finding 6).
5. **A sale mid-period.** The seller's bill stands. Under the bracket basis the unit is not billed again until the next
   period. Under the other bases the buyer is billed too if they had no bill, and not at all if they had one
   (findings 1 and 2). From the next period only the buyer is billed.

### C. Recurring billing

1. **Period uniqueness.** `unitsBilledInPeriod` reads shared bills by their unit and own bills by each line's unit id,
   in every status including cancelled, under the notice's row lock. Correct, and for `TIERED_AREA` only (finding 2).
2. **Stop and resume.** The run re-reads `isActive` under the same lock the stop and the cancel take, so a stopped
   notice raises nothing and a resumed one bills the current period only; periods missed while stopped are not billed
   back. A stopped notice can be cancelled by period. Correct.
3. **Register changes.** Targets and assessments are re-read every run. Correct from the next period; within a period
   see findings 1 and 2.
4. **Timing.** Calendar months, half-years and years in UTC; the job runs at 02:00 UTC so its clock matches the period
   key. There is no proration: whoever is billed pays the whole period, which agrees with Art. 11. A notice's own first
   period is skipped, and a failed period is recorded and never retried.

### D. Settlement and payment

1. **Cash.** The credit is the ليرة notes plus the foreign notes at a rate kept to four places, rounded to the whole
   pound. Change arises only from a foreign note and is the credit less the balance, so it cannot exceed what was
   tendered; ليرة above the balance is refused. Correct. See finding 19.
2. **Partial payment.** Allowed at the single counter: `paidAmount` grows, the bill stays UNPAID until it is covered to
   within half a pound, and anything above the balance is refused. Correct.
3. **Several bills.** Every bill is locked in id order before any is written, the sums are checked against what the
   clerk was shown, and one refusal rolls the whole set back. The ledger entries reconcile with the cash that changed
   hands for every mix of notes. Correct.
4. **Whish.** A success for any amount but the one quoted, or for a bill that moved on, is set aside as MISMATCHED and
   credits nothing; a clerk cannot then confirm the claim as it stands. Correct. Online payment is paused.
5. **Custody.** A handover locks both wallets, refuses more than the collector holds, and posts the same amount out of
   custody and into the safe. A collector cannot receive his own. Correct.
6. **Shared bill.** The payer must be named, must be a debtor, and must not be a merged-away file; a payer on an
   ordinary bill is refused. Correct.
7. **Rate.** Read `FOR SHARE` in the payment's transaction and stamped on the entries. See finding 18.
8. **Idempotency.** Checked under the bill's lock and bound to the bill, method, collector, reference and the sum or
   the notes; anything else under the key is refused. Correct. See finding 18.

### E. Reversal, cancellation, correction

1. **Reversal.** An opposing row of exactly the original amount; the bill returns to UNPAID with the recomputed
   balance; the wallet entries are opposed at their original rate, with two reasoned exceptions (a collector's cash
   already handed in is refunded from the safe, and the one row of a cash settlement that carried the notes is refunded
   its own credit). A reversal cannot be reversed and a receipt cannot be reversed twice. Correct.
2. **Cancelling a bill.** Refused when cancelled, when a claim is under review, or when any money is on it. Correct.
3. **Cancelling a notice.** Applies the same rule per bill for the periods named, reports each bill left with its
   reason, stops the notice, in one transaction. Correct.
4. **Corrections.** The tracing rules are careful and well tested. The limits are finding 4: no change to a bill, no
   credit, nothing for tiered or paid bills.

### F. Edge cases and races

1. **Two issuers.** Finding 11.
2. **Two clerks, one bill.** The row lock serialises them and the second is refused as already paid. Correct, tested.
3. **Merge during billing.** The absorbed file's bills move to the file that stays, except collisions (finding 20).
4. **No units.** Rate bases: amount 0, no bill, no error. FLAT to all: charged. FLAT to a category: not targeted,
   subject to finding 3(c).
5. **No area under the bracket basis.** Reported by name with the unit, not skipped. Their other units are unbilled
   until it is fixed, except those they share.
6. **No matching citizens.** The issue refuses with a code that says which of three reasons applies; the preview
   answers zeros; the recurring run records SKIPPED.
7. **Rate 0 or missing.** Foreign notes are refused with no rate; the schema refuses 0. Correct.
8. **Zero-amount bill.** Cannot be raised by any path, and the ledger would refuse a payment on one.

### G. Treasury

1. **Go-live.** A payment credits a wallet only when its moment is at or after the stamp, and a document dated the
   go-live day is never placed before the opening entry, so that day is live at any hour. A payment dated before
   go-live needs a finance role and is audited as crediting no wallet. Correct.
2. **Closed day.** Refused before a receipt number is drawn, again in `post`, and by the database trigger for a day
   closed mid-flight. Today cannot be closed. Correct.
3. **Balances.** Every outflow is judged behind the wallet lock, net per wallet, against the balance now and, when
   back-dated, against every day's close since. Correct.

---

## What the tests cover and what they miss

| Area | Covered by | Not covered |
|---|---|---|
| A | `assessment.spec`, `fee-exemption.spec`, `fee-matrix.spec`, `tiered-area.spec`, `unit-levels-billing.spec`, `occupancy-fanout.spec`, `billing-census.integration`, `fee-notice-scope.integration`: the bearer matrix, exemptions, the review and habitability holds, scope, bracket boundaries, duplex factors | One unit on two cards under PER_UNIT or PER_AREA (the bracket basis has this test). A house priced from its census unit. A vacant unit with no confirmation. An area of 0. Land under a rate notice to all citizens as a decided outcome. A FLAT category notice charging owner and tenant of one shop. `fee-exemption.spec` line 169 asserts finding 3(c) as intended. |
| B | `co-owner-billing.spec`, `co-owner-billing.integration`, `shared-bill-view.spec`, `shared-unit-bills.integration`: every split mode, fallbacks, archived owners, the shared bill end to end | That the owners' amounts sum to the unit's fee under PER_UNIT. A card the census does not back beside recorded owners, as a total. Two tenants in one flat. A bracket notice to one named co-owner. A responsible owner whose file stops claiming the flat. |
| C | `recurring-due-date.spec`, `recurring-billing-audit.integration`, `notice-batch-cancel.integration`, `shared-unit-bills.integration` (D8) | A holder change mid-period under PER_UNIT or PER_AREA. A unit gained mid-period by a citizen who already holds a bill, under any basis. A held unit released mid-period, for a citizen with and without another bill. A period key at a year or month boundary. A notice for one citizen whose file is archived. |
| D | `payment-ledger.integration`, `payment-settlement.integration`, `payment-settlement.plan.spec`, `tendered-cash.spec`, `finance-audit.integration`, `whish-settlement.spec`, `payment-status-transitions.spec`: thorough, including races and lock order | A rate changed between the screen and the press on a single payment. A single payment sent with no retry key twice. |
| E | `payment-ledger.integration` (reversal), `finance-audit.integration` (cancel), `notice-batch-cancel.integration`, `bill-corrections.spec`, `correction-bills.integration` | Any correction against a `TIERED_AREA` bill. Any correction against a paid bill (`correction-bills.integration` line 363 asserts it is not listed). |
| F | `finance-audit.integration` (one key, two presses), `payment-ledger.integration` (two clerks) | Two issuers with two keys. A merge or an archive during a run. |
| G | `payment-settlement.integration` (live treasury, closed day), `tendered-cash.spec` (go-live day) | Nothing found missing in the files listed. |

---

## Recommendations, by impact

Items 1 to 4 and 12 turn on a product or legal decision that is not the code's to settle; each names the question.

1. **One period rule for every basis (findings 1 and 2).** Decide whether a period's bill may be supplemented. Either
   way, record each line's unit id under PER_UNIT and PER_AREA and extend the already-billed check to them, so no unit
   is charged twice. If supplements are refused, list what a run left unbilled so the shortfall is visible.
   *Test:* the D8 integration case repeated for PER_UNIT; and two citizens with a unit released mid-period, one with
   another bill and one without, asserting the same outcome for both.
2. **FLAT by category (finding 3).** Charge a target only when their current record holds a chargeable unit of the
   category. Then decide whether co-owners share one amount and whether the bearer applies.
   *Test:* invert `fee-exemption.spec` line 169; four co-owners of one shop sum to one amount; owner and tenant of one
   shop yield one charge.
3. **Corrections that reach every bill (finding 4).** Recompute a tiered run the way `splitSharedUnitBills` does
   (the spec's Phase 6b), list paid bills as "refund to consider", and decide on an adjustment document.
   *Test:* an exemption granted after a tiered bill and after a paid bill both appear in the list.
4. **Vacancy (finding 5).** Decide whether «شاغرة» without a standing «تأكيد الشغور» is a review conflict or simply
   billed, and whether a confirmation lapses at the year's end.
   *Test:* an owner's card stating «شاغرة» with no confirmation is charged or held, and a confirmation from last year
   no longer relieves.
5. **Debtors from the unit, not the run (finding 6).** Build a shared bill's debtors from the unit's current holders
   whoever the notice targeted. *Test:* a bracket notice to one of three co-owners raises a shared bill with three
   debtors.
6. **Count a unit once per citizen under every basis (finding 7).** Apply the bracket basis's de-duplication before the
   per-unit and per-area sums. *Test:* the probe's two-card case yields one unit.
7. **Several full payers for one unit (finding 8).** Treat a card the census does not back beside recorded owners, and
   two tenants in one flat, as review conflicts, or divide them. *Test:* the amounts on one unit never exceed its fee.
8. **Price a house from its census unit (finding 9).** Read the unit's area and type for a house's one unit as
   `preferLinked` does for a flat. *Test:* an area corrected on the unit changes the next bill; a two-storey house with
   an untyped card weighs two roofs.
9. **Attached filings (finding 10).** Decide whether a later filing adds to or replaces the holdings billing reads.
   *Test:* a file with two filings is billed for the open cards of both, or the earlier cards are closed on attach.
10. **Duplicate notices (finding 11).** Warn in the preview, or refuse without confirmation, when an active notice with
    the same basis, target and period exists. *Test:* two issues with two keys and the same content raise one set.
11. **Small arithmetic and labels (findings 14, 15, 16).** Round the amount, not the unit count; refuse an area of 0 as
    unassessable; compare a due date with the municipal day. *Test:* the owners' amounts sum to the rate within a
    pound per owner; a bill is not overdue on its due day in Beirut.
12. **Land under rate notices, and the written rules (findings 12 and 21).** Decide whether a notice with no category
    charges land and tents, and bring `municipal-tax-assessment-rules.md` into line with the decisions that replaced
    it, the owner-borne exemption of uninhabitable units first.
13. **The rest (findings 13, 17, 18, 19, 20).** Re-check a responsible owner's file at billing time and report the
    unit; record an archived single target as SKIPPED; send the expected credit with a single payment and require its
    key; cap or review large change; cancel a colliding bill as part of the merge.
