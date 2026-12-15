# The dashboard's statistics: what each figure counts

Last verified for the heat map held to the town (`fix/citizen-form-fields-heatmap-view`), 2026-12-14; before that for the heat map's full view (DR-19), 2026-12-14; before that for the heat map card and its shared grid (DR-18), 2026-12-14; before that against the code: `feat/dr-17-heatmap-backend` (D3-725): the heat map in the API, 2026-12-14; `feat/dr-15-dashboard-batch-2b-cards` (on `feat/dr-13-dashboard-batch-2b-backend`, D3-723): the old-debt and treasury cards, 2026-12-14; `feat/dr-13-dashboard-batch-2b-backend` (on `feat/dr-14-dashboard-batch-2a-cards`, D3-721): batch 2's old debts and treasury in the API, 2026-12-14; `feat/dr-14-dashboard-batch-2a-cards` (on `feat/dr-12-dashboard-batch-2a-backend`, D3-722): batch 2's field-work cards, 2026-12-14; `feat/dr-12-dashboard-batch-2a-backend` (on `feat/dr-11-dashboard-batch-1-cards`, D3-720), 2026-12-14.
**Built:** batch 1's figures in the API (DR-09) and its cards (DR-11); batch 2's field-work figures in the API (DR-12) and their cards (DR-14); batch 2's old debts and treasury in the API (DR-13) and their cards (DR-15).
Each definition below was proven with a query; the queries and their results are in D3-716's pull request.

**Who sees them:** SUPER_ADMIN and VIEWER (decided 2026-12-12). AUDITOR keeps today's dashboard. Counts and totals
only: no citizen, inspector, collector or payee is named.

## Rules every figure follows

- **A unit counts** when its building's lifecycle is `IN_USE` or `DERELICT` and its type is not `PILOTIS` or
  `EMPTY_FLOOR`. This is `census.unitsTotal`'s rule, so the unit figures add up to it.
- **Days, months and years are Beirut's.** A bill's due year is read straight from `dueDate`, which holds the due day
  itself and no time of day.
- **A file merged into another is not counted** (`citizen_merges` with `undoneAt` null).
- **Currencies are never added together.** A money figure is one amount per currency.

## Where they are

`GET dashboard/analytics` carries them. Units by type is `census.unitsByTypeId`, for every dashboard reader; the rest
is `manager`, for `DASHBOARD_STATS_ROLES`, its shape in `packages/shared-schemas/src/dashboard-stats.ts`. One query file
per domain in `application/features/reporting/dashboard-stats/`, read in the same database snapshot as the totals beside
them. `maskAnalytics` removes the section by role and each part by feature **after** the cache; a part is absent, never
null.

**Raise the cache key's version when a part is added** (`analytics:v4` since DR-13). During a deploy a process of the build
before would otherwise serve the new part without knowing which feature hides it.

## Batch 1 (DR-09, DR-11)

| Figure | Definition | Needs |
|---|---|---|
| Units by status | Counted units by `units.unitStatus`; empty is «not stated». | `buildings` |
| Vacant: confirmed, awaiting, neither | Counted units whose status is `VACANT`, by their standing vacancy record (`endedAt` null). **Confirmed:** observed this calendar year and not awaiting (`vacancyProvenFor`). **Awaiting:** an inspector's report the office has not confirmed. **Neither:** no standing record, or a confirmation from an earlier year. | `buildings` |
| Units by type | Counted units by `units.unitTypeId`, named from `unit_types`. A unit with none counts under the system type of its base (`units.unitType`), the type it is given the next time it is saved (decided 2026-12-14). Every base a counted unit can have has a system type, so `NONE` should stay empty. | `buildings` |
| Fee-exempt units | Counted units exempt today, by billing's rule (`feeExemptSql`): an exemption holds to the end of its last day. Added by DR-12. | `buildings` |
| Units with no area | Counted units with no `unitArea`, unsurveyed ones included. Wider than the quality check `UNITS_WITHOUT_AREA`, which lists only occupied or surveyed units. Added by DR-12. | `buildings` |
| Collection rate by year | By the year a bill fell due. **Billed:** bill amounts less what was written off, without cancelled bills. **Collected:** `paidAmount` on those bills, whenever it was paid. Rate = collected ÷ billed; no rate when nothing was billed. Old debts are in, under their own years. | `fees` |
| Collected by method | Receipts (`payment_transactions.amount`) by method, all time. A reversal is a negative row, so the sum is net. | `fees` |
| Requests by status | `citizen_requests` by status. | `requests` |
| Total turnaround time (the headline) | Average days from filing (`createdAt`) to hand-over (`completedAt`), over completed requests. The wait for payment is included, and the label says «total» (decided 2026-12-14). | `requests` |
| Processing time (secondary) | The same requests, from the moment nothing was left to pay: `paidAt`, or `createdAt` for a free request, which has no `paidAt`. Never shown without the headline. | `requests` |
| Open requests, oldest | `OPEN_REQUEST_STATUSES`: awaiting payment, in review, ready for pickup. Oldest = days since the earliest of them was filed. | `requests` |

**On the cards (DR-11):** the vacant units show as «confirmed» and «unconfirmed» (awaiting plus neither), with the awaiting
count under them, then the fee-exempt units (not when Fees is off) and the units with no area (DR-14). The collection
columns are the latest five years per currency; the card's table has them all.

**Batch 2's cards (DR-14).** Survey progress is one bar per zone, rounded down; a zone with no units says «—», and the
units in no zone come last. The damage card's heading counts restricted use and worse, as «مبانٍ متضررة» on the
buildings page does (decided 2026-12-14); its bars start at minor damage, and the rest are said in words. The visits
grid is a table of seven weekdays by five weeks. The «أسر مغتربة» line under the population figure is the files that
live abroad, with the files nobody asked about.

## Batch 2 (DR-12 to DR-15)

| Figure | Definition | Needs |
|---|---|---|
| Buildings by damage level | Every building by its current level: the newest assessment on it or on any of its units. Reuse `BuildingsService.currentDamageLevels`. A building with none is «never assessed». | `buildings` |
| Units not fit to live in | Counted units, not buildings, that billing charges nothing on: the reading that applies to the unit, its own or its building's, says so (`uninhabitableSql`). A later «غير مصنّف» with no answer does not release one. | `buildings` |
| Survey progress by zone | Counted units, and those surveyed (`COMPLETE` or `VACANT_CONFIRMED`), by the zone holding the building's `parcelNumber`. `sharedParcelNumbers` is not read, so a building counts once. No zone is its own row; a zone with no units is listed with 0. | `buildings` |
| Field visits | Door visits (point 3 below) by weekday and week: five weeks, Monday first, the current one last. A day still to come is null, not 0. | `buildings` |
| No-answer rate | Door visits with outcome `VISITED_NO_ANSWER` ÷ all door visits of the same five weeks. The API sends the two counts. | `buildings` |
| Average per inspector per week | Door visits that name an officer ÷ the weeks in which each officer made at least one, so a week away does not lower it (decided 2026-12-14). With one inspector at work it is that person's own average. | `buildings` |
| Registrations | Households registered in the same five weeks, never added to the visits. Show it beside the no-answer rate (point 3 below). | `buildings` |
| Expatriate files | Non-resident files (`NON_RESIDENT_OWNER`) by `users.livesAbroad`: abroad, elsewhere in Lebanon, not asked. Files, not people. | — (always sent) |
| Old debts by year | Billed, collected, cancelled, written off, owed and waiting, summed over the fee types of `ArrearsReportService.report()`. In LBP, the only currency an old debt has. «Waiting» is not in «billed». | `arrears` |
| Wallet balances | The sum of each wallet's entries, from `TreasuryService.overview()`, with the wallet's name, type and currency, never its owner (decided 2026-12-14). Collectors' custody is one total per currency: a custody wallet's name can identify its collector. | `treasury` |
| Pending expense requests | `expense_requests` with no decision, from the same overview. | `treasury` |
| Income and expenses by month | Six months of `treasury_entries` by `occurredAt`, the current one last, per currency that moved in them. A month that ended before the go-live is null, not 0 (decided 2026-12-14). **Income:** `CITIZEN_PAYMENT` and `INCOME_VOUCHER`. **Expenses:** `EXPENSE_VOUCHER`. Opening balances and transfers are left out, and so is `ADJUSTMENT`, which nothing writes yet (docs/finance.md §7.2). A reversal lowers the month it was made in. | `treasury` |
| Last daily count | Every wallet counted on the latest counted day: expected, counted and the signed difference, as recorded. The reason and who counted are not sent. | `treasury` |

**Before the treasury goes live** (`treasuryGoLiveAt` null) its part is `{ active: false }` and nothing else: the card says «not active»,
not zero.

Nothing was dropped from the two batches: every row has a working query.

**The old-debt and treasury cards (DR-15).** Both are for `DASHBOARD_STATS_ROLES`, each with its own feature on
(`arrears`, `treasury`). The old-debts table has one row per year (billed, collected, still owed) and a totals row, with
cancelled, written off and approved-not-billed in one line under it. The design's files-per-year, late-penalty and
«للمطابقة» figures are not drawn: the API does not send them. The treasury card says «not active» as its own state, draws
one plot per currency, gives a month before the go-live no column («—» in the table), and draws no bar for a negative
income (the table and the tooltip say it). The last count is «matching», or each differing wallet in words and colour.

## The heat map (DR-17)

`GET dashboard/heatmap?layer=&unitTypeIds=&min=`, for the same two roles, needs `reporting`, `buildings` and `cadastre`.
The card on «لوحة التحكم» (DR-18, `components/admin/heatmap/`) shows the four layers without type filters or a limit
control; those are on the full view (DR-19, `dashboard/heatmap`), which the card links to. The full view keeps the
layer, the unit types and the minimum (5 to 25) in the URL, and always states how many units were left out for privacy
and how many have no location. Both views fill each
square the server sent, on the server's own grid (`HEATMAP_LATITUDE_STEP`, `HEATMAP_LONGITUDE_STEP`), in four
`--viz-step-*` bands against the highest square (the survey: against 100%), fades what is outside `city-boundary.geojson`
(no file: nothing is faded), and never smooth, so no colour spreads over a dropped square. Both open on the whole town
and stay there: the opening view is as far out as they zoom, it does not drag, and a reader who zoomed in and left the
town is brought back to its border (`backToTown`). With no border and no cadastre file there is no town to hold, and the
map moves freely. On the dashboard the two unit cards share one column beside the map. The shapes are in
`packages/shared-schemas/src/heatmap.schema.ts`, the code in `application/features/reporting/heatmap/`. Not cached.

It answers squares of 150 m, highest value first. Each adds up the counted units in it, narrowed to the types chosen. A
unit stands at its building's own point, or at its parcel's when the building has none.

| Layer | A square's value |
|---|---|
| `people` | The sum of `actualHouseholdMembers`, each household once, at its home. The households are the population figure's. |
| `units` | The count of units. |
| `arrears` | What is still owed on overdue bills (`overdueTotal`'s rule), in the municipality's base currency only. By the unit of each charge; a late penalty is at its charge's unit, an old debt at the unit on its line. Refused while `fees` is off. |
| `survey` | The share of units surveyed, 0 to 1. |

- **A household's home** is a dwelling it is recorded in today: as tenant or free occupant, or as owner when the unit is
  «مشغولة من المالك» or has no recorded status. A unit it lets, keeps empty or opens for a season is not its home. With two,
  the owner-occupied one comes first, then a tenancy, then the unrecorded one, and among equals the latest.
- **The limit.** A square with fewer than 5 units (`HEATMAP_MIN_UNITS`) is not sent; `min` raises it and a lower one is
  refused. It counts units, not homes: 5 units with one family among them are shown. It is lifted (`minUnits: null`) only
  on `units` with business types alone; one dwelling type among them keeps it. The grid is fixed, whatever the filters.
- **Always said beside the map:** `hiddenUnits`, the units in the squares dropped, and `unlocatedUnits`, those with no point.
- **Why the map does not add up to the figure beside it:** `valueWithoutUnit` is the people with no home in the census, or the
  overdue money on no counted unit (a charge on a person, a bill from before charges), for the whole town whatever the types
  chosen. `otherCurrencies` is what is overdue in any other currency.

## What to watch when building

1. **Methods do not add up to `collectedTotal` once credits exist.** Lowering a paid charge takes the excess off the
   bill and holds it as a credit, while the receipt stays. Receipts = paid on bills + credits raised − credits applied.
   Show the two figures as different things; do not test them as equal.
2. **The type fallback must be in the query.** In the seeded local town 27 of 44 units have no `unitTypeId`; a plain
   group by that column makes «no type» the largest row.
3. **A registration is logged as a visit (DR-12).** Registering a household on a unit also writes a `COMPLETE` visit
   (`census-sync.service.ts`), under whoever registered it, office staff included. The visit figures count these
   apart, so the no-answer rate and the average per inspector speak of door visits only (decided 2026-12-14). Their only
   mark is a fixed note, kept in one constant (`REGISTRATION_VISIT_NOTE`, `registration-visit.ts`): a row is a
   registration when it has that exact note and no retry key. **Never reword the note:** stored rows would turn into door
   visits. The cost of the rule: an inspector who registers a family at the door often logs nothing else, while a closed
   door is always logged, so the no-answer rate reads high. That is why the registrations are sent with it.
4. **«Neither» is not the «شغور بحاجة إلى تأكيد» worklist.** The worklist also takes in units under construction and
   standing buildings outside the counted lifecycles, and leaves out flats with a current tenant.
5. **An empty month has no row.** The chart needs the month list generated, as the analytics query does.
6. **`billedTotal` adds every currency together**, so the years match it only when theirs are added the same way.
7. **Request and treasury figures lag by up to the cache's life** (`DASHBOARD_CACHE_TTL_SECONDS`, 60 seconds by default).
   A request changing status, a voucher, a transfer and a count do not clear the dashboard's cache (accepted 2026-12-14).
   A citizen's payment does.
8. **Test on fixtures.** The local seed has no bills, requests or treasury entries. `dashboard-fixture.testing.ts` has
   all three and an approved old-debts batch.
9. **A month's income can be negative.** A bill in LBP paid with a dollar note puts dollars in and takes the LBP change out,
   as the wallets record it, and a month can reverse more than it received. The chart must draw below zero.
10. **Old debts are in two parts.** «Collection by year» holds the same bills under the same years. Never add the two.
11. **An old-debt year is the debt's own**, not the year it was collected in. The report's collections by calendar year are
   not sent.

## Left out

- **Possible later** (the data supports them; the approved design does not show them): co-owned and multi-level units; areas; residency status; files with no phone; unverified fields; merges;
  registrations per month; late penalties; fines; credits; billing runs; open and overdue cases; requests by type;
  staff by role; quality checks; damaged units.
- **Already on screen:** household sizes, duplicate suspects.
- **Would show names:** visits per inspector, recent audit activity.
- **Not ours:** complaints by status. They live in Day3ati.
