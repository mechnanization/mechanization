# Billing scenarios: the test town

Last verified against the code: `chore/billing-matrix-slice-5` (on `chore/billing-matrix-slice-4`): the matrix's fifth slice (the narrow presets under a type, a place and one person; each frequency, with a fee type and without), `expectBills` taking `frequency` and `feeTypeId`, and the time, money, scale suites and `ledger-invariants.testing.ts` (BF-70), 2026-12-07; `chore/billing-matrix-slice-4` (on `chore/billing-matrix-slice-3`): the matrix's fourth slice, each target × the other bases, a union and its intersection, the kinds of file (BF-70), 2026-12-07; `chore/billing-matrix-slice-3` (on `chore/billing-matrix-slice-2`, `feat/billing-place-filters` merged in): the matrix's third slice, unit types, the place and one person, and `town.zone` / `town.unitType` (BF-70), 2026-12-07; `chore/billing-matrix-slice-2`: the matrix's second slice, PER_AREA and TIERED_AREA × the three narrow presets, and FLAT × them as `it.failing` until BF-77 (BF-70), 2026-12-07; `chore/billing-matrix-slice-1`: the matrix's first slice, six cells (BF-70), 2026-12-07; `fix/billing-fee-type-report-legacy` (on `feat/billing-charge-write-off-payer`): the case for a bill from before 0129 of
another notice of the same type, and the fees by type on the owed-invariant town (BF-78), 2026-12-06;
`feat/billing-late-penalty` (on `fix/billing-supplementary-due-date`): the late
penalty's thirteen months (BF-42), 2026-12-06; `fix/billing-supplementary-due-date` (on `feat/billing-owed-reports`): the case for a
supplementary bill's due date (BF-76), 2026-12-06; `feat/billing-owed-reports` (on `feat/billing-charge-screens`): the owed invariant
across the readers (BF-14 part 4), 2026-12-06; `feat/billing-charges-issue` (on `feat/billing-fee-types-planner`): no shared unit
bill since BF-12, the cases BF-12, BF-21 and BF-29 added (parts under TIERED, the FLAT payer, once per fee type, the
race, the supplementary charge, an archived file), 2026-12-04; `feat/billing-foundation` (on `develop@e503633c`),
2026-12-03.

The billing scenario harness (Jira BF-03). One synthetic town of about forty named households, and
one rule for every case: a notice must bill exactly the people and amounts the case names, three times
over (the preview, the issue, and the recurring run for the next period), and every bill must keep the
billing invariants. Synthetic data only: no name, number or place in the town belongs to anyone.

| File | What it holds |
|---|---|
| `town.testing.ts` | The town (`HOUSEHOLDS`, `BUILDINGS`, `CARD_ONLY`), `buildTown`, `extendTown`, each unit's facts, and the ids a notice names: `town.zone('Z1')`, `town.unitType('PHARMACY')` or `town.unitType({ base: 'SHOP' })` |
| `expect-bills.testing.ts` | `expectBills(harness, notice, expected)` and `invariantBreaches` |
| `ledger-invariants.testing.ts` | BF-70's invariants after every step, from `fee_charges` and `payment_allocations` alone: `ledgerBreaches` (no unit charged twice per fee type and period, co-owners' parts whole, a bill's allocations its paid amount and its amount its standing charges) and `owedBreaches` (the citizen file, the portal, the fee screen's headline and the dashboard each say what the open charges owe) |
| `throwaway-database.testing.ts` | `throwawayDatabaseUrl`: refuses any database but a throwaway one on this machine |
| `billing-scenarios.integration.spec.ts` | The cases |
| `billing-matrix.integration.spec.ts` | BF-70: the regression matrix, each basis × each payer preset on the whole town, then unit types, the place (sectors, pasted أرقام عقارات) and one person's units (BF-24 to BF-26), each under every basis, a category and a type as one union cut by a place, and the kinds of file (`residences`), the narrow presets under each target, and each frequency with a fee type and without; the grid in docs/billing-charges-plan.md §12 |
| `billing-time.integration.spec.ts` | BF-70 «Time»: a small town of its own run month by month from January 2026 to January 2027 (a monthly notice, a typed one, an annual one on the flats sold), one change a month — a new tenant, an exemption granted and lifted, a tenant leaving owing, a retype, a sale, a co-owner added, a flat uninhabitable and read habitable again, a unit surveyed, a file merged and one archived, a vacancy confirmation lapsing — each month's bills, the preview taken before the run, payments, and both invariant sets after every month |
| `billing-money.integration.spec.ts` | BF-70 «Money» and «Races»: part payment, a third party paying, a bulk settlement and its reversal, «شطب» of one charge, «براءة ذمة» before and after, both invariant sets after each step; two issuers at once, a sale during the run, a payment during the night's penalty job |
| `billing-scale.integration.spec.ts` | BF-70 «Scale»: a town of `BILLING_SCALE` households (5,000 in the plan) seeded in bulk, the preview, the issue and the run of one notice each timed, every household billed once, the ledger invariants held. Opt-in, being slow |
| `owed-invariant.integration.spec.ts` | BF-14: after payments, a charge's «شطب», a cancelled bill and a bill from before 0129, every reader of what is owed (the bill, the citizen's profile and bill list, the town's summary and dashboard, «المستحق على عقار») agrees with the charges |
| `late-penalty.integration.spec.ts` | BF-42: eleven bills due 31 January 2027, one notice each, judged night by night from the deadline to February 2028 by the late-penalty job (paid, part-paid, unpaid, cancelled, written off, a fee type switched off, receipts dated before the night they were entered after, a reversed receipt entered again, a penalty waived), with the money tables untouched and every bill the sum of its standing charges. The clock is the night the job is given and the moment each receipt carries; the one reversal is moved to its story's moment with the append-only trigger lifted for that statement in its own schema |

## Running it

It runs only against a throwaway Postgres 17 on this machine. It refuses a remote host, the local dev
database (`municipality_db_local`) and port 5434, and it is skipped while `TEST_DATABASE_URL` is unset.

```bash
docker run -d --name bf-pg17-test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=billing_test \
  -p 127.0.0.1:5441:5432 postgres:17-alpine
TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:5441/billing_test \
  pnpm --filter @mechanization/backend exec jest src/application/features/fees/scenarios
docker rm -f bf-pg17-test
```

CI runs it with the other database suites (`localhost:5432/test`).

The scale suite is skipped unless `BILLING_SCALE` names a number of households. Each step must finish under
`BILLING_SCALE_CEILING_MS` (120,000 by default), a guard against a tenfold regression rather than a budget; the
timings are printed when it ends:

```bash
BILLING_SCALE=5000 TEST_DATABASE_URL=… pnpm --filter @mechanization/backend exec jest billing-scale
```

## What a case asserts

`expectBills` issues a notice first due 2026-03-31 (annual unless the case names a `frequency`, and under a fee type
when it names a `feeTypeId`), then runs the recurring biller on 15 April 2027, and checks the first period
and the one holding that day (2027, 2027-04 or 2027-H1), each named by `periodKeyFor`. A `ONCE` notice must have the run write nothing. It checks:

1. **The bills.** Each person's bill, for 2026 and again for 2027, equals the case's `expected`. Since BF-12 no
   shared unit bill is written (D16): co-owners pay parts on their own bills, and `sharedBills` is 0. A household the case leaves out must be billed nothing. A failure prints a diff
   household by household.
2. **The preview matches the issue.** The billed people, the revenue and the people
   «تعذّر احتساب رسمهم» are the same in the preview as in what the issue wrote.
3. **The invariants** (not under FLAT, whose bills name no unit):
   - no unit is charged in full more than once per notice and period;
   - on a notice that reaches every co-owner, the co-owners' parts add up to the whole;
   - whoever is charged for a unit is the person the bearer rule names. Under OCCUPANT that is the
     occupant, or the owner of a flat nobody else occupies; under OWNER it is the owner. This is today's
     payer rule, and the payer table (BF-20) replaces it here.

The notice is stopped afterwards, so the next case's recurring run bills nothing of it.

## Adding a household

1. Add it to `HOUSEHOLDS` with a key (`H42`), a synthetic name, and its kind of file (`residence`,
   `archived`, `mergedInto`).
2. Give it what it holds. A census unit goes in `BUILDINGS`, with its `status`, `owners` (with `shares`
   and `ownerBillingMode` for co-owners), `occupants`, `former` spells, and `vacancyConfirmed` (or `vacancyReported`: an inspector's report awaiting the office, D-5), `exempt`,
   `uninhabitable` or `ownerCardSays`. A holding known only from a card goes in `CARD_ONLY`.
3. **Every whole-town case now reaches it.** Work out by hand what each one should charge it, from the
   documented rules, and add that to the case's `expected`. Never copy a figure from the engine's output.

A household that only one case needs (a gap case, for example) is added in that case with
`extendTown`, after the whole-town cases, so it changes none of their figures. Give its unit a type or
a property kind the town's other cases do not reach (`CLINIC`, `WAREHOUSE`).

## Adding a case

```ts
it('what the notice is, in a sentence', async () => {
  await expectBills(
    harness,
    { basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 100_000, targetType: 'BUILDING_CATEGORY', targetCategories: ['BUILDING'] },
    { own: { H01: 100_000 /* … */ }, shared: { 'b1-09': { amount: 1_500_000, debtors: ['H11', 'H12'] } }, unassessable: ['H38'] },
  );
});
```

Write the expectation from the rule, with a comment naming it wherever the reason is not obvious (for
example «D5: the responsible owner is not the only debtor»). If the engine disagrees:

- **Your reading of the rule is wrong.** Correct the expectation, and cite the rule that corrected you.
- **The engine breaks a documented rule.** If a sprint ticket already fixes it, write the case as
  `it.failing('… (BF-xx)')`, asserting the correct outcome. It stays green while the gap is open and turns
  red the day the fix lands; that is the signal to make it an ordinary `it`. Check by running it once as
  `it` that it fails for the reason the ticket names, not for a setup error. If no ticket covers the
  breach, file one in the sprint (label `found-in-sprint`, «relates to» BF-03) and only then add the case.

Each engine ticket of the billing sprint adds its own cases here.
