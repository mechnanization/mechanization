# Building Census, Zone/Building Numbering & War Damage — Implementation Plan

> **Status:** **Seven phases complete** (P1-T1 … P5-T7, plus Phases 6 and 7, 2026-09-10).
> **Phase 7 (§12) is the most recent work and the first thing to read** — it makes
> «منشأة جديدة» preselected on an empty parcel, stops an unlinked card saving
> silently, gives the editor's matrix section something to say in edit mode, and
> makes عدد الطوابق a ceiling on «إلى الطابق».
> **Phase 6 (§11) is the phase before it.** It adds
> register-first building creation *and* fixes fifteen defects found reviewing
> Phases 1–5 — several of them in behaviour those phases had marked ✅, including
> «حفظ سريع», which had never reached the server at all. Its DB-backed suites
> have **not** been run; see §11.3 before trusting it in the field.
> The handful of things deliberately not covered are listed under "What is not
> covered" in §6 and §10 — none of them block field use.
> **Last verified against the code:** `fix/cadastre-missing-outlines`: §1, the outlines the first trace missed, 2026-12-14; `feat/dr-16-sharper-town-border` (D3-724): §1, the town border from the parcels, 2026-12-14; `fix/duplicate-building-distance`: §10.3, the duplicate guard asks only about a structure within 5 m or one that cannot be measured, 2026-12-12; search-first Add Person, the standalone unit area editor and the preselected unit opened in the citizen form, 2026-12-11; `feat/fx-15-units-touch` (on `feat/fx-16-unit-type-chips`): §15, touch on the units step (FX-15), 2026-12-10; `feat/fx-16-unit-type-chips` (on `feat/fx-17-editor-levels`): §15, the unit type as chips in the units step (FX-16), 2026-12-10; `feat/fx-17-editor-levels` (on `feat/fx-10-unit-levels-api`): §15, the editor's levels segment and house mode (FX-17), 2026-12-10; `feat/fx-10-unit-levels-api` (on `develop@d89f02a2`): §15, `levels` on a matrix save and on create (FX-10), 2026-12-10; `refactor/fx-31-drawer-unit-panel` (D3-708 FX-31): the cases page's drawer draws the selected unit with the matrix's `UnitActionPanel` and its writes with `useUnitWrites`, the file table below, 2026-12-11; `feat/fx-25-vacancy-report-screens` (D3-702 FX-25): §18, a report and its confirmation on screen, 2026-12-11; `fix/billing-card-census-add-type` (on `feat/billing-card-unit-types`): §17, the census card picker's «إضافة وحدة» by unit type (BF-82), 2026-12-06; `feat/billing-card-unit-types` (on `fix/billing-unit-delete-charges`): §17, a citizen's cards filed by unit type (BF-23), 2026-12-06; `feat/billing-payer-review-rules` (on `feat/billing-foundation`): §18, vacancy relief confirmed by the year (its renewal, the «شغور بحاجة إلى تأكيد» worklist and count) and two occupants in one flat as a review conflict, 2026-12-03; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): the occupancy writes named in `OccupancyWritesService` after GOD-05, 2026-11-27; `feat/unit-types` (on `chore/migration-0109`): §17, «أنواع الوحدات», 2026-11-21; `chore/migration-0105`, `chore/migration-0106` and the building types
> (on `develop@e9e79ff`, uncommitted): §16, «أنواع المباني» and «قائمة الإعفاء من الرسوم» on the unit
> drawer, 2026-11-16.
> **Created:** 2026-09-09 · **Branch to use:** `feat/building-census` (off `develop`)
> **Owner:** Hashem Nasrallah
>
> Phase 1 was implemented on `update-form` rather than a new branch — nothing is
> committed yet, so the changeset can still be moved wherever it belongs.
>
> **Phase 5 (2026-09-10)** closed the gap Phases 1–4 left: the census could be
> *pointed at* from a registration and nothing ever *acted* on the link. See §10.
> It also added the building lifecycle and the duplicate-structure guard.
> **Subdivision and deed modelling (رقم القسم, مفرز/غير مفرز) is deliberately
> deferred — see §10.5, which is the first thing to read before touching unit
> identity.**

---

## 0. How to use this document

This file is written so a **fresh Claude session with no prior context** can pick up the work.

If you are that session, do this first:

1. Read this whole file.
2. Read [schema.prisma](../apps/backend/src/infrastructure/prisma/tenant/schema.prisma) — the tenant data model.
3. Read [property.schema.ts](../packages/shared-schemas/src/property.schema.ts) and
   [field-flag.schema.ts](../packages/shared-schemas/src/field-flag.schema.ts) — the validation spine.
4. Check §6 "Progress log" to see what is already done. **Every task P1-T1 …
   P5-T4 is complete** — §6 lists every file each phase touched, the decisions
   taken inside them, and what is deliberately not covered. **§10 is Phase 5**
   and is the most recent work; read §10.5 before touching unit identity, and
   §10.8 for what is still open.
5. Read the **database-state note** in §1 before assuming there is data to
   migrate, and the **three decisions inside P2-T8** in §5 before touching
   anything under `features/fees`.
6. The user will tell you which **Phase** and **Task ID** to continue from (e.g. "continue from P3-T2").

**Conventions used below:** `P1-T2` = Phase 1, Task 2. Every task has an acceptance
criterion. Do not start a later phase before the earlier one's acceptance criteria pass.

---

## 1. Repository facts a new session needs

| Thing | Value |
|---|---|
| Monorepo | pnpm workspaces — `apps/backend`, `apps/frontend`, `packages/shared-schemas` |
| Backend | NestJS + Prisma. Layers: `application/features/<name>/`, `presentation/controllers/` |
| Frontend | Next.js App Router, route shape `app/[tenant]/[locale]/[adminPath]/(protected)/…` |
| Validation | Zod, shared between both apps, in `packages/shared-schemas/src/` |
| Multi-tenancy | **Schema-per-tenant** in Postgres (`tenant_<slug>`), plus a separate registry schema |
| Tenant schema file | `apps/backend/src/infrastructure/prisma/tenant/schema.prisma` |
| Migrations | `.../tenant/migrations/NNNN_name/migration.sql` — **hand-written, idempotent SQL** (`DO $$ … IF NOT EXISTS`), not `prisma migrate dev` output |
| Latest migration on disk | `0033_building_lifecycle` (applied to staging; **0032 and 0033 not applied to production**) → next number is `0034` |
| Apply migrations | `pnpm db:deploy:local` / `:staging` / `:production`; dry run via `pnpm db:status:*` |
| Typecheck | `pnpm typecheck` · Lint: `pnpm lint` |
| Language | **Arabic-first, RTL.** Enum values are stable English machine strings; Arabic display labels live in `packages/shared-schemas/src/labels.ts` |
| Offline-first | Field officers submit from phones with no signal — IndexedDB queue + `clientSubmissionId` idempotency + `apps/frontend/public/sw.js` |
| Map | Mapbox GL. Main component `apps/frontend/components/admin/fullscreen-map.tsx` |
| Cadastre assets | Served at `/t/:tenantSlug/cadastre/assets/:assetName` — `cadastre.geojson`, `parcels.geojson`, `parcel-polygons.geojson`, `city-boundary.geojson` |

### Critical pre-existing facts (verified 2026-09-09)

Struck-through items were true when the plan was written and were **changed by
Phase 1**. They are kept rather than deleted so a later session reading old code
comments or old branches recognises what it is looking at.

- **`parcel-polygons.geojson` already exists.** Produced by
  `apps/backend/src/application/features/cadastre/parcel-geometry.ts` (custom half-edge
  face-tracing) and uploaded by the cadastre import. Consumed by
  `zone-editor-map.tsx:122`; `fullscreen-map.tsx` does **not** load it.
  ~~Polygons are not in the database.~~ → **P1-T4 put them there** (`Parcel.boundary`).
  The "1,702 polygons" figure in the original plan was stale: the current tracer
  produces **1,806 faces covering 1,800 of albazourieh's 1,825 parcels** (98.6%);
  25 stay point-only. The committed asset had been left at an older 1,798 and was
  regenerated in Phase 1.
- **The tracer looks twice** (`cadastre/parcel-outline-recovery.ts`, 2026-12-14). The
  first trace loses an edge where two lines only share a corner, so some parcels
  came back with no outline or welded to a neighbour. A second trace is asked about
  those parcels alone, and its outline is refused when it is under 20 m², holds
  another number, or lies over an outlined parcel. A weld is split only when every
  number on it gets its own. albazourieh now has **1,822 of 1,825** outlined and 10
  numbers sharing one (37 before); معركة 2,554 of 2,566 and 20 (30 before). The rest
  are lines the survey never drew or never closed, and only the survey office can
  add them. A municipality already imported gets this at its next cadastre import.
- **`city-boundary.geojson` is the parcels joined into one outline** (D3-724,
  `cadastre/town-boundary.ts`), for every municipality, at its cadastre import.
  Gaps between the traced parcels are closed (18 m first; 40, 80 and 160 m only
  for a town still in pieces), holes are filled, and a label with no traced
  outline is tied to the edge by a narrow strip when it is within 320 m. The
  older outline, a hull over the parcel *labels*, is kept when no shapes were
  traced, when they are too scattered to join, or when the joined one would lose
  a parcel the hull holds: `ZonesService` refuses a parcel outside this file.
  The hull cut 58 ha of parcel land out of البازورية and 86 ha out of معركة, and
  left four of معركة's parcels outside. A municipality imported before this keeps
  its hull until its cadastre is imported again.
- **`turf.polygonize` crashes on this cadastre input.** Never reach for it. Use the
  existing `parcel-geometry.ts`.
- ~~**`Parcel` has `latitude`/`longitude`/`pointCount` only** — no geometry column.~~
  → `Parcel.boundary Json?` added in 0030. Holds a bare GeoJSON geometry:
  `Polygon`, or `MultiPolygon` for the **6 parcels** the survey drew as several
  disconnected pieces.
- ~~**A building has no existence today.**~~ → `buildings`, `units`,
  `unit_occupancies` and `damage_assessments` exist as of 0030. `PropertyEntry`
  and `BuildingUnit` are unchanged apart from a nullable link each, and **remain
  authoritative for billing until P2-T8**.
- ~~**`FLAG_PATH` matches `personal.x`, `contact.x`, `properties.N.x` only.**~~
  → P1-T7 added `properties.N.units.M.<field>`.
- **`floor` is `String`** on `BuildingUnit` — `"الأرضي"`, `"ground"`, `"0"`, `"G"` all
  coexist, and it stays that way deliberately. `Unit.floor` is an `Int`, and
  `parseFloorLabel` in `packages/shared-schemas/src/numbering.ts` is the one-way
  door between them.

### Database state (verified against both projects, 2026-09-09)

This is the fact that decides how much the backfill actually matters, and it is
not what the plan assumed when it was written:

| | production (`thbgwfbcqdougbjvgvyw`) | staging (`lzgbjcwtzqyrbeoolvdz`) |
|---|---|---|
| citizens | **0** | 5 (test records) |
| registrations / property cards | **0 / 0** | 5 / 5 |
| `building_units` | **0** | 5 |
| parcels | 1,825 | 1,825 |

**Production holds municipality staff accounts and the imported cadastre, and no
citizen data at all — there is nothing to backfill there.** The staging records
are disposable test data (the user has confirmed they can be deleted).

Two consequences worth carrying forward:

1. `backfill-buildings.ts` is not a migration risk on production today. It will
   matter when real surveying starts, and it is idempotent, so it can simply be
   re-run then.
2. The census tables will be populated by **field officers using the Phase 3 UI**,
   not by the backfill. Phase 2 and 3 should be built for that path first; the
   backfill is a compatibility bridge for cards filed before the UI existed, and
   the only cards that will ever exist are the ones staff enter from now on.

---

## 2. Locked decisions

These were debated and approved. Do not re-litigate them; if you think one is wrong,
raise it with the user before changing course.

| # | Decision | Why |
|---|---|---|
| D1 | `Building` is a **first-class table anchored to a parcel**, independent of any `Registration` | You cannot colour, count, or filter what has no row. Creating the shell before surveying is the whole point. |
| D2 | Occupancy is a **join table `UnitOccupancy`**, never scalar `ownerCitizenId`/`occupantCitizenId` columns | Two nullable FKs cannot express co-owners, owner-abroad + tenant, or tenancy history. Lebanese inheritance makes multi-owner the normal case. |
| D3 | Damage is an **append-only `DamageAssessment` log**, not an overwritten enum | A building damaged Oct 2024 and repaired 2026 needs history, an observer, and a source. |
| D4 | Damage levels use the **UN-Habitat 5-level scale verbatim** | Already the vocabulary of Beirut Municipality, Bourj Hammoud, UNDP and Balamand-CREEMO. Keeps data aggregatable with national reconstruction datasets. The habitability split (`UNSAFE_EVACUATE` vs `RESTRICTED_USE`) is what aid distribution turns on. **Reaffirmed 2026-10-05:** a sixth level, `UNINHABITABLE` (`0067`), was added and then retired (`0071`) — whether a place can be lived in is its own answer (D25), not a rung on this scale. |
| D5 | **`UNDER_CONSTRUCTION` is NOT a damage level** | It is a lifecycle state and already exists in `UnitStatus`. Mixing it in would erase damage history. |
| D6 | **No `WAR_DAMAGE` case type.** A `Case` is a *failed visit*; damage is a *fact about a structure* | Otherwise "resolve" is ambiguous — revisited, or repaired? A `Case` may reference a `DamageAssessment`. |
| D7 | Building code = **`ZONE-PARCEL-SUFFIX`**, delimited, anchored on رقم العقار | The deed already prints the parcel number; the cadastre validates it; the citizen recognises it. Delimiters remove the `A1B2` ambiguity. |
| D8 | Unit code = **floor-derived `floor×100 + seq`** (`0304` = floor 3, unit 4) | Self-describing — a collector reads the floor off the code without opening the app. |
| D9 | The **UUID is the identity; the code is a derived display attribute** | UPRN's lesson: identifiers are permanent, addresses change. Store `codeSuffix` durably, recompute `code`. |
| D10 | Survey status is a **state machine on the Unit**, rolled up to the Building | "Never attempted" vs "three visits, no answer" is the actual dispatch decision. |
| D11 | Building/parcel colour shows the **worst** status among its units, not the majority | Consistent with the existing precedent in `unitStatusField`: an unknown unit is billed, not exempted. An unsurveyed flat must not hide behind 11 surveyed ones. |
| D12 | Blanket reason **auto-fills per-field reasons as an overridable default** — it does not replace them | A single reason on 30 fields leaves the reviewer with nothing actionable. |
| D13 | `Zone` membership stays derived from `parcelNumber`; **no `zoneId` column on `Building`** | Two sources of truth would drift on the first zone reassignment. |
| D14 | Store both `officialCode` (ours) and `postedNumber` (what's painted on the door) | If the register says `0304` and the door says `12`, the collector trusts the door. |
| D15 | Do not reuse `PropertyType`/`UnitType` for structures — add `StructureType` and **map it explicitly** (§3.6) | Three overlapping vocabularies would be a permanent maintenance trap. |
| D16 | The registration form **writes into the census**, through one shared service, after the registration commits | The link columns existed from 0030 and nothing acted on them. Two doors (form, matrix) must record the same four facts identically, and a census failure must never cost a municipality a registration. See §10.1. |
| D17 | Lifecycle is a **third axis on `Building`**, not a `StructureType` value and not a `DamageLevel` | What a thing *is*, what has *happened to it*, and where it is in its *own life* are independent. Folding any pair together is D5 restated. A shell under construction is excluded from the survey denominator; it is not damaged, and it is not a kind of building. See §10.2. |
| D18 | A second structure on an occupied parcel requires an **explicit acknowledgement**, refused server-side | §4.4's lock solves the opposite problem — it *guarantees* two officers surveying one block from opposite ends get different suffixes, silently. Q5's clockwise sweep is a handbook convention, not a check. See §10.3. |
| D19 | **A building's entrance is placed by a person or not at all** — the parcel centroid is never used as a default pin. **Reaffirmed in Phase 6** (§11), which creates buildings from the registration form and gives them no pin: `latitude IS NULL` already means "nobody has stood here", and the ledger's «بلا مدخل مُثبت» tile turns that into a work queue | The centroid is the middle of the *plot*, where no building stands; offered to every structure on a parcel it produced *byte-identical* coordinates that no clustering rule can separate; and it was stored in the same column as a surveyed fact, so a guess became indistinguishable from one. A building may still be saved with no pin — it then has no dot of its own and its residents draw on the parcel. See §10.4 and §10.6. |
| D20 | **رقم القسم and مفرز/غير مفرز are deferred, not rejected** | They are real and legally superior to both `unitCode` and `postedNumber`, and adding them touches ownership, billing and conflict detection at once. Deferred deliberately rather than half-done. See §10.5. |
| D21 | The staff map keeps **two layers with two grouping rules**: the census layer is one pin per *building*, the registration layer one dot per *parcel* | They answer different questions. P5-T5 made the second match the first and drew a dot on top of every building pin; P5-T7 reverted it. Before changing a marker's grouping, check which layer already answers the question. See §10.6. |
| D22 | **Every raw query writes its schema into its SQL.** Never rely on `search_path`, and never on `current_schema()` | The app reaches Postgres through a transaction pooler, where session settings are not guaranteed to follow a statement. It produced a real 42P01 on a table that exists, once, unreproducibly. Enforced by `raw-sql-is-schema-qualified.spec.ts`. See §10.7. |
| D24 | A registration may **create** the structure it names, but only on an explicit tap, and never without its units | Not selecting a building is evidence of a control below the fold, not of a new building; and a shell with no units links the card while recording no occupancy, which is §10.1's under-billing arriving through the fix for it. See §11. |
| D25 | **Habitability is a second answer beside the level**, prefilled where the level decides it (decision, 2026-10-05) | A sound building stripped of its windows and services cannot be lived in, and a cracked one can; folding that into the level broke the donors' scale (D4). Collapse and evacuation lock «غير صالحة»; none and minor damage start at «صالحة» and can change; restricted use must be answered. A reading that says nobody can live there may carry a re-inspection day, and exempts the unit from every fee until a later reading says otherwise (owner-borne fees too since 2026-10-07). See §14. |
| D26 | **عدد الطوابق counts built levels under a roof — the ground floor and a «طابق أعمدة» included, the roof never** (decision, 2026-10-07) | The matrix is a picture of the structure, so a pilotis row stays a row; the roof is not a floor. The audit of 2026-10-07 found 75 buildings whose top row was empty — the roof counted, or the old default of 3 left standing. The editor says what is counted, and warns when the top rows hold nothing (`emptyTopFloors`, never for a house or a building still going up) with a one-click lowering; existing buildings are lowered only by a guarded correction the municipality approves. |
| D27 | ~~A duplex is two flats, or one flat on the entrance level with both levels' area~~ (decision, 2026-10-07) — **replaced by D28** | Neither form could be read by billing once a duplex was priced differently from two flats. |
| D28 | **One home on several levels is one unit with `levels`; a flat weighs the municipality's per-roof factor, a house one roof per storey; a house that grows is asked which it is** (decision, 2026-10-17; migration 0095) | The municipality charges per roof: a duplex 1.8 roofs where two stacked flats are 2, the factor kept per municipality in settings and never guessed. A «منزل» card names no unit, so a second unit on its structure used to orphan the household and open a second card (five production files, 2026-10-14). See §15. |
| D23 | **Verification builds use their own `distDir`** (`pnpm build:check`) | `next build` and `next dev` share `.next`; building while the dev server runs corrupts it and produces runtime 500s that point at nothing. The frontend twin of the `nest build` EBUSY note in §6. See §10.7. |

---

## 3. Target data model

### 3.1 New enums (`packages/shared-schemas/src/enums.ts`)

Follow the existing file's style: `export const X = [...] as const;` +
`arabicEnum(X, 'رسالة')` + `export type X = z.infer<…>`. Arabic labels go in `labels.ts`.

```ts
/** What physically stands on a parcel. See §3.6 for the mapping to PropertyType/UnitType. */
export const STRUCTURE_TYPE = [
  'RESIDENTIAL_BUILDING',   // مبنى سكني — multi-unit
  'INDEPENDENT_HOUSE',      // منزل مستقل / فيلا
  'COMMERCIAL_CENTER',      // مجمع تجاري / مركز محلات
  'WAREHOUSE_HANGAR',       // مستودع / هنغار
  'MIXED_USE',              // سكني-تجاري
  'TENT_SHELTER',           // خيمة / مأوى — see D-open-2
] as const;

/** Per-unit survey progress. Building-level status is a rollup (§3.3). */
export const SURVEY_STATUS = [
  'NOT_SURVEYED',        // غير ممسوحة — never attempted
  'VISITED_NO_ANSWER',   // زيارة بلا رد
  'PARTIAL',             // بيانات ناقصة
  'COMPLETE',            // مكتملة
  'REFUSED',             // رفض إعطاء البيانات
  'INACCESSIBLE',        // يتعذر الوصول
  'VACANT_CONFIRMED',    // شاغرة مؤكدة
  'DEMOLISHED',          // مهدومة
] as const;

/** UN-Habitat rapid building-level damage assessment scale. Do not alter — see D4. */
export const DAMAGE_LEVEL = [
  'NOT_AFFECTED',      // غير متأثر
  'SAFE_MINOR_DAMAGE', // أضرار طفيفة — آمن
  'RESTRICTED_USE',    // استخدام مقيد
  'UNSAFE_EVACUATE',   // غير آمن — إخلاء
  'TOTAL_COLLAPSE',    // انهيار كلي
  'UNCLASSIFIED',      // غير مصنّف
] as const;

/** Where a damage reading came from. Affects how much to trust it. */
export const DAMAGE_SOURCE = ['FIELD_VISIT', 'SATELLITE', 'SELF_REPORTED', 'OFFICIAL_REPORT'] as const;

/** Why a visit did not become a registration. NOTE: no WAR_DAMAGE — see D6. */
export const CASE_TYPE = [
  'UNIT_UNREACHABLE',   // مقفل / لم يتم الرد
  'ACCESS_REFUSED',     // رفض إعطاء بيانات
  'VACANT_UNCONFIRMED', // شاغر قيد التحقق
  'OWNERSHIP_DISPUTE',  // نزاع ملكية
  'GENERAL_NOTE',       // ملاحظة عامة
] as const;

/** A person's relationship to a unit. Mirrors OccupancyType, kept separate so a
 *  unit-level role can exist without a Registration behind it. */
export const OCCUPANCY_ROLE = ['OWNER', 'TENANT', 'FREE_OCCUPANT'] as const;
```

Extend `CASE_STATUS` from `['OPEN','RESOLVED']` to
`['OPEN', 'SCHEDULED', 'RESOLVED']` (`SCHEDULED` = a revisit date is set).

### 3.2 `Building` (new)

```prisma
/// One physical structure standing on a parcel. Exists independently of any
/// citizen or registration: the municipality creates the shell first, then
/// surveys the units inside it. This is what makes an unsurveyed apartment a
/// row that can be counted, coloured and filtered rather than an absence.
model Building {
  id String @id @default(uuid()) @db.Uuid

  /// رقم العقار this building stands on. A string, not an FK, for the same
  /// reason Zone.parcelNumbers is: `cadastre:import` rebuilds the parcel table
  /// wholesale, and a routine survey correction must not cascade buildings away.
  parcelNumber String

  /// The durable half of the code — just the per-parcel suffix, e.g. "A".
  /// Assigned in order of first creation on the parcel. Letters I and O are
  /// skipped (they read as 1 and 0). This never changes once assigned.
  codeSuffix String

  /// Denormalised display code, `ZONE-PARCEL-SUFFIX` e.g. "A-1042-B".
  /// DERIVED — recomputed whenever the parcel's zone changes. Never treat as
  /// identity; the UUID above is the identity. See D9.
  code String @unique

  /// What residents call it — "بناية النور". Free text, optional.
  name String?

  /// What is actually painted on the building. May disagree with `code`; when
  /// it does, the collector trusts this one, so both get printed on notices.
  postedNumber String?

  structureType StructureType

  /// The entrance, not the centroid — this is the dot a collector navigates to.
  /// Nullable: a building may be created from a desk before anyone stands at it.
  latitude  Float?
  longitude Float?

  floorsCount Int @default(1)

  /// Maintained by trigger (see migration 0030). The map styles off these
  /// without an N+1 query.
  unitsTotal    Int @default(0)
  unitsSurveyed Int @default(0)

  notes String?

  createdById String? @db.Uuid
  createdBy   User?   @relation("BuildingCreatedBy", fields: [createdById], references: [id])

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  units             Unit[]
  cases             Case[]
  damageAssessments DamageAssessment[]
  propertyEntries   PropertyEntry[]

  @@unique([parcelNumber, codeSuffix])
  @@index([parcelNumber])
  @@index([latitude, longitude])
  @@map("buildings")
}
```

### 3.3 `Unit` (new — the canonical unit)

> **Naming note:** this is a *new* table called `units`. The existing
> `BuildingUnit`/`building_units` table stays for now and gains an FK to it
> (§3.7). Do not rename `BuildingUnit` in Phase 1 — that breaks billing.

```prisma
/// One canonical unit inside a building — شقة, محل, عيادة.
///
/// The unit exists whether or not anyone has been surveyed in it. That is the
/// entire point: a flat nobody answered is a row with survey_status =
/// NOT_SURVEYED and no occupancy, which the map can colour and the cases page
/// can filter. Before this table it was nothing at all.
model Unit {
  id         String   @id @default(uuid()) @db.Uuid
  buildingId String   @db.Uuid
  building   Building @relation(fields: [buildingId], references: [id], onDelete: Cascade)

  /// Signed. Basement negative, ground 0, first floor 1. NOT a string — see D8
  /// and the `floor` normalisation in P1-T5.
  floor Int

  /// Sequence within the floor, 1-based. `floor*100 + seq` is `unitCode`.
  sequence Int

  /// Derived display code, floor-based: floor 3 unit 4 -> "0304", basement 1
  /// unit 2 -> "B102". Self-describing to a collector on foot.
  unitCode String

  /// What is actually on the door, if different.
  postedNumber String?

  unitType UnitType

  /// Orientation — يمين / يسار / أمامي. Free text, matches existing `side`.
  side String?

  unitArea Decimal? @db.Decimal(12, 2)

  /// حالة الوحدة — reuses the existing enum. Null still means "nobody was
  /// asked", and is still billed. See isUnoccupied() in enums.ts.
  unitStatus UnitStatus?

  surveyStatus SurveyStatus @default(NOT_SURVEYED)

  notes String?

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  occupancies       UnitOccupancy[]
  cases             Case[]
  damageAssessments DamageAssessment[]
  buildingUnits     BuildingUnit[]

  @@unique([buildingId, floor, sequence])
  @@index([buildingId])
  @@index([surveyStatus])
  @@map("units")
}
```

### 3.4 `UnitOccupancy` (new — D2)

```prisma
/// Who is in a unit, in what capacity, and when. A join table rather than two
/// FK columns on the unit, because a flat routinely has an owner abroad, a
/// tenant living in it, and two co-heirs on the deed — and because a previous
/// tenant is information the municipality needs, not history to overwrite.
model UnitOccupancy {
  id     String @id @default(uuid()) @db.Uuid
  unitId String @db.Uuid
  unit   Unit   @relation(fields: [unitId], references: [id], onDelete: Cascade)

  citizenId String @db.Uuid
  citizen   User   @relation("UnitOccupant", fields: [citizenId], references: [id], onDelete: Cascade)

  role OccupancyRole

  /// أسهم out of 2400, OWNER rows only — mirrors PropertyEntry.shares.
  shares Int?

  /// Null `toDate` = current. Historical rows keep their dates.
  fromDate DateTime  @default(now())
  toDate   DateTime?

  /// The registration this occupancy was established by, when there is one.
  /// Null for an occupancy recorded directly on the unit matrix before the
  /// citizen's full file exists.
  registrationId String?       @db.Uuid
  registration   Registration? @relation(fields: [registrationId], references: [id], onDelete: SetNull)

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([unitId])
  @@index([citizenId])
  @@index([unitId, toDate])
  @@map("unit_occupancies")
}
```

### 3.5 `DamageAssessment` (new — D3/D4)

```prisma
/// One observation of a structure's condition at a point in time. Append-only:
/// the current level is the latest row, and a building repaired in 2026 keeps
/// the row that says it was unsafe in 2024.
///
/// Attaches to a Building, or to a Unit for the "top three floors gone, ground
/// floor shop still trading" case. Exactly one of the two is set.
model DamageAssessment {
  id String @id @default(uuid()) @db.Uuid

  buildingId String?   @db.Uuid
  building   Building? @relation(fields: [buildingId], references: [id], onDelete: Cascade)

  unitId String? @db.Uuid
  unit   Unit?   @relation(fields: [unitId], references: [id], onDelete: Cascade)

  level  DamageLevel
  source DamageSource @default(FIELD_VISIT)

  /// «صالحة للسكن؟» — beside the level, not a level (D25, 0071). Null: a reading from before the question, or an unclassified one.
  habitable Boolean?
  /// The day to come back, on a reading that says nobody can live there (0068, 0071).
  reinspectAt DateTime?

  /// Free text — what was actually seen. "الطابق الرابع مهدوم، الدرج غير سالك".
  observations String?

  assessedAt DateTime @default(now())

  assessedById String? @db.Uuid
  assessedBy   User?   @relation("DamageAssessedBy", fields: [assessedById], references: [id])

  createdAt DateTime @default(now())

  cases Case[]

  @@index([buildingId, assessedAt])
  @@index([unitId, assessedAt])
  @@index([level])
  @@map("damage_assessments")
}
```

### 3.6 `StructureType` ↔ existing enums (D15)

The three vocabularies must not drift. Write this map in `enums.ts` next to the enum
and use it everywhere; do not hand-code the correspondence at call sites.

| `StructureType` | Legacy `PropertyType` | Default `UnitType` for generated units |
|---|---|---|
| `RESIDENTIAL_BUILDING` | `BUILDING` | `APARTMENT` |
| `INDEPENDENT_HOUSE` | `HOUSE` | `INDEPENDENT_HOUSE` |
| `COMMERCIAL_CENTER` | `BUILDING` | `SHOP` |
| `WAREHOUSE_HANGAR` | `BUILDING` | `WAREHOUSE` |
| `MIXED_USE` | `BUILDING` | `APARTMENT` |
| `TENT_SHELTER` | `TENT` | `INDEPENDENT_HOUSE` |

**`LAND` has no building** and never gets one — a land card stays a bare
`PropertyEntry`. `TENT_SHELTER` exists so a tent settlement can be mapped and
revisited like anything else; see open question **Q2** before implementing it.

### 3.7 Modifications to existing models

```prisma
model PropertyEntry {
  // … existing fields unchanged …
  /// Optional link to the canonical structure. Nullable through the whole
  /// transition; see §5 Phase 2 for the backfill and the authority rule.
  buildingId String?   @db.Uuid
  building   Building? @relation(fields: [buildingId], references: [id], onDelete: SetNull)
  @@index([buildingId])
}

model BuildingUnit {
  // … existing fields unchanged …
  /// Link from the per-registration unit row to the canonical unit.
  unitId String? @db.Uuid
  unit   Unit?   @relation(fields: [unitId], references: [id], onDelete: SetNull)
  @@index([unitId])
}

model Case {
  // … existing fields unchanged …
  caseType CaseType @default(GENERAL_NOTE)

  buildingId String?   @db.Uuid
  building   Building? @relation(fields: [buildingId], references: [id], onDelete: SetNull)

  unitId String? @db.Uuid
  unit   Unit?   @relation(fields: [unitId], references: [id], onDelete: SetNull)

  /// A case may point at the damage reading that prompted it — but it does not
  /// own it, and resolving the case says nothing about the damage. See D6.
  damageAssessmentId String?           @db.Uuid
  damageAssessment   DamageAssessment? @relation(fields: [damageAssessmentId], references: [id], onDelete: SetNull)

  scheduledRevisitAt DateTime?

  @@index([caseType])
  @@index([buildingId])
  @@index([unitId])
}

model Parcel {
  // … existing fields unchanged …
  /// Parcel outline as GeoJSON, copied from the `parcel-polygons.geojson` the
  /// cadastre import already derives. Stored here so the server can answer
  /// "is this pin inside this parcel?" without shipping 1,702 polygons to it.
  /// Null for the ~6% of parcels face-tracing could not close.
  boundary Json?
}

model Registration {
  // … existing fields unchanged …
  /// «سبب عام لنقص البيانات» — one reason the officer states once, used to fill
  /// each individual field flag's reason when they did not write a specific
  /// one. It does NOT replace per-field flags — see D12.
  blanketFlagReason String?
}

model User {
  // … add the back-relations …
  unitOccupancies    UnitOccupancy[]    @relation("UnitOccupant")
  damageAssessments  DamageAssessment[] @relation("DamageAssessedBy")
  buildingsCreated   Building[]         @relation("BuildingCreatedBy")
}
```

---

## 4. Numbering specification

### 4.1 Building code

```
<ZONE>-<PARCEL>-<SUFFIX>
   A  -  1042  -   B
```

- **ZONE** — `Zone.code` for the zone whose `parcelNumbers` contains this parcel.
  If the parcel is in no zone, use `X`. **Derived at render time, never stored
  as an FK** (D13).
- **PARCEL** — `Parcel.parcelNumber` verbatim.
- **SUFFIX** — `Building.codeSuffix`. Allocated per parcel in creation order:
  `A, B, C, … H, J, K, … N, P, Q, …` — **`I` and `O` are skipped.** After `Z`,
  continue `AA, AB, …`. Most parcels only ever have `A`.

**Suffix allocation order for a fresh parcel survey:** start at the building whose
entrance is nearest the parcel's street frontage, then proceed **clockwise**.
Write this into the field officers' handbook — the rule matters less than it being
fixed, so two surveyors produce the same answer.

**Recompute rule:** `code` is regenerated when (a) the building is created,
(b) the parcel is added to or removed from a zone, or (c) a zone's `code` changes.
`codeSuffix` and the UUID never change. Any job that rewrites codes must do so in a
single transaction because of the `@unique` constraint.

### 4.2 Unit code

`unitCode = pad(floor × 100 + sequence, 4)` for floor ≥ 0; `"B" + pad(|floor| × 100 + sequence, 3)` for basements.

| floor | sequence | unitCode |
|---|---|---|
| 0 (ground) | 1 | `0001` |
| 1 | 2 | `0102` |
| 3 | 4 | `0304` |
| 12 | 1 | `1201` |
| −1 (basement) | 2 | `B102` |

**Floors are 0-indexed, and `Building.floorsCount` counts what stands above
ground** — every built level under a roof, the ground floor and a «طابق أعمدة»
included, never the roof (D26). So an N-storey building's top floor is `N-1`,
and a قبو is a negative floor that does not move the count. Phase 7 (§12.4) makes that a rule rather
than a coincidence: a blueprint may not name a floor above `floorsCount - 1`,
and where only one of the two numbers is stated the other is derived from it.

### 4.3 Full reference

`A-1042-B-0304` = zone A, parcel 1042, building B, third floor, fourth unit.
Print `postedNumber` alongside it on any notice where it differs (D14).

### 4.4 Offline allocation

Field phones create buildings offline. Two officers in the same parcel will both
want suffix `A`. Rule:

1. Client mints a **UUID** and a **provisional suffix** it computes from what it has
   cached. It shows the code with a "مؤقت" badge.
2. On sync the server re-allocates the real suffix inside a transaction that takes a
   row lock on the parcel, and returns the authoritative `code`.
3. The client replaces the provisional code and, if it changed, surfaces a one-line
   notice so the officer does not keep quoting the old one.
4. The reallocation writes an `AuditLogEntry`.

**Never let a provisional code reach a printed receipt.** See §7 Q4.

---

## 5. Phases

### Phase 1 — Foundation (no UI) — ✅ **complete 2026-09-09**

Goal: the tables exist, are populated from existing data, and the map has geometry
to draw into. Nothing user-visible changes.

| ID | Task | Acceptance | Result |
|---|---|---|---|
| P1-T1 | Add the six new enums + `CASE_STATUS` extension to `enums.ts`; Arabic labels in `labels.ts`; export the `StructureType` map from §3.6 | `pnpm typecheck` passes; every enum has a label | ✅ `typecheck` clean. Every enum has ar **and** en labels, each `satisfies Record<T, string>` so a missing one is a compile error. Also added `SURVEYED_STATUS` + `isSurveyed()` — the trigger in 0030 needs a definition of "surveyed" and it must not be a second opinion. |
| P1-T2 | Add `Building`, `Unit`, `UnitOccupancy`, `DamageAssessment` to `schema.prisma`; add the §3.7 modifications | `pnpm db:generate` succeeds | ✅ `pnpm db:generate` succeeds; `prisma validate` clean. |
| P1-T3 | Write `migrations/0030_building_census/migration.sql` — idempotent, following the `0027_cases` style. Include the `unitsTotal`/`unitsSurveyed` maintenance trigger and the `Parcel.boundary` column | `pnpm db:status:local` clean after `pnpm db:deploy:local` | ✅ Applied to staging; `db:status:local` reports "already up to date". Trigger verified in a rolled-back transaction across insert / status change / delete / **cross-building move** (both sides recount). Added a `CHECK` that a `DamageAssessment` names exactly one of building/unit — Prisma cannot express it. |
| P1-T4 | Persist parcel polygons: extend the cadastre import to write `parcel-polygons.geojson`'s features into `Parcel.boundary` | Row count with non-null `boundary` ≈ 1,702 for albazourieh | ✅ **1,800 / 1,825** after a real `cadastre:import` from `bazoreyye.kmz`. (The 1,702 in the plan was stale.) All 1,800 verified: closed rings, ≥4 points, each parcel's own point inside its outline's bbox. |
| P1-T5 | **Floor normalisation.** Add `Unit.floor Int`; write `parseFloorLabel(s: string): number \| null` in shared-schemas handling `الأرضي/ground/G/0`, `ط1`, `-1`, `قبو/basement`. Keep the legacy `BuildingUnit.floor` string untouched | Unit-tested against the distinct `floor` values actually in the DB (query them first) | ✅ 53 tests. The DB was queried first and holds only `"0"`, `"1"`, `"2"` — which proves nothing, so the suite covers the shapes a free-text RTL input actually produces instead. Legacy column untouched. |
| P1-T6 | **Backfill script** `apps/backend/src/scripts/backfill-buildings.ts` … Idempotent, `--dry-run` first | Re-running produces zero new rows; a spot-check of 10 parcels matches by hand | ✅ Run against staging: 5 cards → 2 buildings, 7 units, 7 occupancies, matching a by-hand derivation row for row. Re-run: **0 created**. Only 2 parcels exist in the data, not 10 — see the database-state note in §1. |
| P1-T7 | Fix `FLAG_PATH` at `field-flag.schema.ts:79` to accept `properties.N.units.M.<field>`; teach `withoutFlagged` to walk the `units` array | New unit tests in `apps/backend/src/application/features/citizens/field-flags.spec.ts` | ✅ 11 new tests; all 27 pre-existing ones still pass. The write path could not store such a flag when Phase 1 shipped; **migration 0031 closed that in Phase 2** — see below. |

> **P1-T6 authority rule (in the script's header):** until Phase 2 completes,
> **`PropertyEntry`/`BuildingUnit` remain authoritative for billing.** `Building`/`Unit`
> are a read-model. Nothing in `fees` may read the new tables in Phase 1. **P2-T8 flips
> this, deliberately and in its own commit.**

#### ✅ P1-T7's unfinished half — closed by migration 0031

A per-unit flag now validates **and** persists. `P3-T3`/`P3-T6` may ship the
per-unit «غير مؤكَّد» control.

*The gap, as it stood after Phase 1:* `citizens.service.ts` maps each unit
straight onto `BuildingUnit`, whose `floor`, `unitType` and `unitArea` were
`NOT NULL`. A flag blanks the field it excuses, so a submission carrying
`properties.0.units.3.unitArea` passed validation and then failed at the INSERT.
Nothing reached it — the only per-unit control in `property-card.tsx` flags the
whole `units` array — so it was latent rather than broken.

*How it was closed:* **migration `0031_unit_fields_flaggable` makes those three
columns nullable.** The plan leaned toward the other option — write the unit into
`Unit` instead, where `unitArea` is already nullable — and that turned out to be
the wrong one. It makes the *legacy* row the lossy one: the card would describe a
flat whose area lives on a table that, until P2-T8, billing did not read, so a
flat with no area would bill as though it had one.

Nullable columns say the true thing where the code already reads it.
`BillableUnit` has carried `unitArea: number | null` since per-unit billing was
written, and `assessCitizen` already refuses to price a PER_AREA notice against a
unit with no recorded area — it returns the citizen as unassessable, by name,
with a reason the municipality can act on. The `NOT NULL` was what stopped the
honest value from ever reaching that.

**What did not change:** `buildingUnitSchema` still requires all three of an
ordinary submission. The only way to store a null is an `UNESTABLISHED` flag
naming that exact unit field, with a written reason, on a record that lands at
«يتطلب مراجعة». The column is nullable; the form is not.

### Phase 2 — Backend services & API — ✅ **complete 2026-09-09**

| ID | Task | Acceptance | Result |
|---|---|---|---|
| P2-T1 | `building.schema.ts` — create/update, `unitBlueprintSchema`, `createDamageAssessmentSchema`, `upsertOccupancySchema` | Schema unit tests | ✅ Also `upsertUnitSchema`/`updateUnitSchema`, `endOccupancySchema` and `buildingFilterSchema` — the controller needed request shapes for the matrix and the ledger, and a hand-rolled `@Query` parse beside a Zod one is how the two drift. 27 tests. |
| P2-T2 | `buildings.service.ts` — `list`, `get`, `create` (§4.4 locked suffix allocation), `update`, `generateUnits`, code recompute | Service tests incl. **concurrent-create allocating distinct suffixes** | ✅ **6 simultaneous creates on one parcel → A,B,C,D,E,F**, against a real Postgres. Serialised by a transaction-scoped advisory lock keyed on `current_schema() || parcel` — namespaced because tenant schemas share a database. |
| P2-T3 | `damage.service.ts` — `record`, `currentLevel`, `history` | Latest-row-wins verified | ✅ Verified with a 2024 `UNSAFE_EVACUATE` and a 2026 `SAFE_MINOR_DAMAGE`: current reads the repair, history keeps both. Ordered by `assessedAt`, not `createdAt` — an assessment typed up a week late describes the visit, not the paperwork. |
| P2-T4 | `buildings.controller.ts` under `/t/:tenantSlug/buildings`, RBAC-guarded | Endpoints reachable; unauthorised roles rejected | ✅ Reads open to all seven staff roles; writes to the four field/administrative ones (matching `CasesController`, not `ZonesController` — creating a building and logging a case are the same afternoon's work); delete SUPER_ADMIN only. |
| P2-T5 | Cases: filter by `caseType`/`buildingId`/`unitId`; `SCHEDULED`; auto-resolve on occupancy | Existing case tests still pass | ✅ Auto-resolve lives in `recordOccupancy` — the moment the thing the case was waiting on happened. Only cases pinned to that exact `unitId`; a case carrying free-text «الطابق الثاني» is **not** resolved, because nothing can tell which of that floor's four flats was meant. |
| P2-T6 | `GET /dashboard/map/buildings` with worst-case rollup (D11) | Single query, no N+1; snapshot test | ✅ Three queries total whatever the municipality's size — buildings, a `groupBy` over unit statuses, one `DISTINCT ON` for current damage. Verified: 2 of 3 units surveyed still reports `NOT_SURVEYED`. |
| P2-T7 | Blanket reason auto-filling unexcused issues, ceiling raised to 120 | Name + phone only, one reason → `REQUIRES_REVIEW` with per-field flags each carrying it | ✅ 9 tests. See the note below on what "name + phone only" can actually mean. |
| P2-T8 | Billing reads `Unit`/`UnitOccupancy` where linked, falls back to `PropertyEntry` | `fees` tests pass against **both** linked and unlinked records | ✅ Both halves tested. **The authority rule from P1-T6 is now flipped.** |

> **The authority rule, as of P2-T8:** where a `BuildingUnit` is linked to a
> canonical `Unit`, the `Unit` wins — **field by field**, not row by row. Where
> there is no link, `PropertyEntry`/`BuildingUnit` still decide, and that is
> permanent rather than transitional: a منزل, an أرض and a خيمة never get a
> `Unit`, and neither does a building on a parcel nobody has surveyed.

#### Three decisions inside P2-T8 worth knowing before touching billing

1. **Per field, not per row.** A generated matrix row has no مساحة; the card it
   was linked to may. Taking the whole canonical row would discard a
   measurement the register already holds and make the citizen unassessable
   under a PER_AREA notice.
2. **Occupancy still comes from the card, never from `UnitOccupancy`.** That
   table records every party to a flat at once — an owner abroad and the tenant
   living in it are two rows on one unit, which is why it is a join table (D2).
   Reading a role from it would require already knowing which of the two is
   being billed, and the answer is on the card the line came from.
3. **A مبنى card with no unit rows is answered from `UnitOccupancy`.** This one
   went through two wrong shapes before the right one, and all three are
   recorded because the wrong ones are tempting.

   **First attempt — relax the guard when the building has a matrix. Reverted.**
   The flats *are* known, so why refuse? Because the assessment does not need
   "does this building have units", it needs **which of them does this citizen
   hold**, and a matrix of twelve flats says nothing about whether this person
   holds one or twelve. Worse, `billableUnits` does not *skip* a BUILDING card
   that is not `isUnsurveyed` — it returns a single unit built from the card's
   own null fields, so the relaxation would bill an entire block as one flat and
   a `PER_UNIT` rate would multiply by it without a murmur.

   **Second attempt — refuse, and defer.** Correct but incomplete: the
   municipality got a named, actionable refusal instead of a quiet wrong number,
   and the citizen went unbilled.

   **What is implemented — `heldThroughOccupancy`.** The question is
   per-citizen, so it is answered by the only per-citizen table:
   `UnitOccupancy`. A BUILDING card that itemises nothing now bills exactly the
   flats this citizen is currently recorded in — no more, and never inferred
   from the building's own count. Three things keep it honest:

   - **The role comes from the occupancy row here, and only here.** That is not
     a contradiction of (2) above but its complement: a *card's* unit rows carry
     no role of their own, so they take the card's. These rows do carry one, and
     they are selected by citizen, so an owner abroad and the tenant living in
     their flat are two rows on one unit and each person gets their own.
   - **Card rows win when both exist.** A card that itemises its flats is the
     citizen's own statement; the occupancies describe the same flats from the
     municipality's side. Counting both would bill a landlord twice.
   - **BUILDING cards only.** A منزل keeps its single unit on the card, so "no
     unit rows" is its normal shape, not a gap.

   An empty occupancy list still refuses, and correctly: the census may know the
   building well and know nothing about this citizen's place in it. Target
   selection was widened to match, deliberately as a *superset* — reproducing
   the rule in SQL would be a second copy that drifts, and over-selecting is
   free while under-selecting is a resident silently never billed.

   > **Proved against a real database**, in
   > `fees/billing-census.integration.spec.ts`. Half of this change exists only
   > as a Prisma `select`, and a join that names the wrong relation or filters
   > the wrong way produces a bill that is quietly wrong while every unit test
   > still passes. The spec goes through `issue()` rather than the assessment in
   > isolation, so it also covers `resolveTargets` — a citizen assessed
   > correctly but never *selected* is the silent under-billing the superset
   > exists to prevent, and it now fails here instead of in production. Eight
   > cases: the linked unit outranking a stale card line, the per-field
   > fallback, flats held only through occupancy, a moved-out tenant ignored,
   > the bearer decision taken per occupancy role, the landlord double-count
   > refused, an unsurveyed building refused *with its reason*, and a محل
   > reachable only through the matrix still being billed.

#### P2-T7: what "name + phone only" can actually mean

The acceptance criterion is met, with one correction to its wording. `isLebanese`
is in `NON_FLAGGABLE_FIELDS` alongside `firstName`/`lastName`, so **no** flag —
blanket or explicit — can excuse it, and a submission of literally name + phone
fails on it. The true minimum is name + `isLebanese` + phone, and from there one
reason fills in every remaining gap. That is the design working, not a gap in it:
the three discriminators decide which fields the record even has, so there is
nothing to flag against without them.

Two limits on what the blanket reason may cover, both load-bearing:

- **Only flaggable paths** — it cannot supply a surname or a discriminator.
- **Only fields that are actually empty.** A value that was entered and is
  *invalid* — a malformed phone, an area of `"abc"` — is a typo to correct, not
  missing data to excuse. Auto-flagging it would blank what the officer typed and
  hide the mistake behind a reason that does not describe it, leaving a household
  unreachable under a note saying nobody was home. Those still fail.

An officer's own reason on a field always wins; the blanket one is a default.

### Phase 3 — Frontend

| ID | Task | Acceptance | Result |
|---|---|---|---|
| P3-T1 | `lib/api-client.ts` — types + fetchers for buildings, units, occupancies, damage; extend `CaseSummary` | Typecheck | ✅ All eleven endpoints, `CaseSummary` extended with the census links and `SCHEDULED`. Also `getZoneParcelIndex` — the editor's code preview needs a parcel→sector answer and no endpoint gives one. |
| P3-T2 | `components/admin/building-editor-dialog.tsx` — zone/parcel picker (auto-fills centroid), auto code preview, name, `postedNumber`, structure type, blueprint generator, mini-map pin picker **rendering `Parcel.boundary`** and refusing a pin outside it | Create a 3-floor / 6-unit building end to end | ✅ Pin refused outside the parcel via `pointInGeometry`; a parcel with no traced outline is treated as unverifiable rather than rejected. A 3-floor / 6-unit building is the form's own defaults. Mapbox loads inside the picker's effect, so the page first-loads at 254 kB without it. |
| P3-T3 | `components/admin/building-unit-matrix-drawer.tsx` — floor-by-floor grid; per-unit badge (`مسجلة (اسم)` / `شاغرة` / `إعادة زيارة` / `غير ممسوحة`); actions: register occupant, log case, mark vacant, record damage | All four actions work from the matrix | ✅ All four, plus building-level damage, the condition log and ending a tenancy. `casesResolved` is surfaced in the toast. |
| P3-T4 | `app/[tenant]/[locale]/[adminPath]/(protected)/buildings/page.tsx` — census ledger, KPI tiles (total, survey %, damaged, unsurveyed units), filters (zone, parcel, survey status, damage level, code/name search) | Filters compose; RTL correct | ✅ Filters compose and are server-side; tiles are aggregated over the filtered predicate, not the page. **Exposed three defects in P2-T2's `list` — see below.** RTL: logical properties only; `dir="ltr"` on codes, coordinates and numbers. |
| P3-T5 | `fullscreen-map.tsx` — load `parcel-polygons.geojson` (it exists; copy the pattern from `zone-editor-map.tsx:122`); add a building-pins layer. **Three visual channels: icon = structure type, fill = survey rollup, ring = damage level.** Cluster to a parcel dot below the building zoom, showing the parcel's worst status | Multi-building parcels show multiple distinct pins; clicking one opens the matrix drawer |  ✅ Three layers over one source, so a building can read *surveyed* and *unsafe* at once. Icons drawn on a canvas, not font glyphs — a missing glyph renders nothing, silently. The parcel aggregate below zoom 16.5 takes the **worst** status (D11) and zooms in rather than opening. Clicking a pin opens the same matrix drawer the ledger opens. |
| P3-T6 | `citizen-form.tsx` — building/unit picker in the property step (locked when launched from the matrix); "حفظ سريع / بيانات ناقصة" one-reason control with presets | Register into a specific unit; quick-save with one reason |  ✅ Needed the census link threaded through six layers — the columns existed since 0030 and **nothing could set them**. `getCitizenForm` returning it is the half that would have been forgotten: without it, editing a phone number silently unlinks the building. 7 tests. Quick save sends `blanketFlagReason`, create-only. |
| P3-T7 | `cases/page.tsx` — tabs (All / إعادة زيارة / رفض ونزاعات / ملاحظات), zone+parcel+building filters, quick `OPEN → SCHEDULED → RESOLVED` updater | Tabs filter correctly |  ✅ Tabs group the types an officer does the same thing about, not one per enum value. Filtering is client-side so the conversion strip keeps meaning «the register's rate». Status is a cycle `OPEN → SCHEDULED → RESOLVED`, labelled by where the tap goes. |
| P3-T8 | Offline: extend the IndexedDB queue for building/unit/case creation; provisional-code badge + post-sync reconciliation notice (§4.4) | Airplane-mode create → reconnect → code reconciled |  ⚠️ Implemented, **not exercised end to end** — see the note in §6. `DB_VERSION` → 2 with a second store; buildings drain **before** registrations, because a queued registration may name a queued building. A reconciled code is *kept* until a person dismisses it. |

### Phase 4 — Field readiness

| ID | Task | Acceptance | Result |
|---|---|---|---|
| P4-T1 | `unit_visits` table + visit logging from the matrix (`unitId, officerId, visitedAt, outcome`) | "3 attempts" visible on the unit | ✅ Migration `0032`. `outcome` reuses `SurveyStatus` rather than declaring a fourth vocabulary (D15), minus `NOT_SURVEYED` — which means nobody went. One action records the visit *and* moves the unit. `officerId` is `SetNull`: a visit stays true after the officer leaves. 5 tests, including the three-attempt count and deleting the officer. |
| P4-T2 | Damage history panel on the building drawer | Repaired building shows both rows | ✅ Newest badged «الحالي», and every row names whether it describes the building or one unit — without that, "top floors gone, ground-floor shop trading" reads as a contradiction. |
| P4-T3 | CSV export for the census ledger, reusing `lib/csv.ts` injection-safe helpers | Export opens clean in Excel with Arabic | ✅ The injection-safe helper did not exist in `lib/csv.ts` and was added (`escapeCell` has no formula guard). Exports the filtered set by paging the ledger's own endpoint. **Verified by executing `buildCsv`** — BOM, `'`-prefixing of `=`/`@`/`-`, doubled quotes, quoted comma cells. |
| P4-T4 | Store the council decision (§7 Q1) in `SystemSettings`; print `code` + `postedNumber` on notices | Notice renders both | ✅ `councilDecisionRef` through schema, service, settings UI and receipt. The footer cites the decision where one exists and the municipal survey authority where none does. Needed `buildingCode`/`postedNumber` on the citizen profile — there was nothing to print. |

---

## 6. Progress log

_Update this table as tasks complete. A fresh session reads it to know where to start._

| Date | Task IDs | Notes |
|---|---|---|
| 2026-09-09 | — | Plan written and approved. No code changes yet. |
| 2026-09-09 | Q1–Q5 | All five open questions answered — see §7. Q2 (tents stay bare `PropertyEntry` cards) is what unblocked P1-T6's scope. |
| 2026-09-09 | **P1-T1 … P1-T7** | **Phase 1 complete.** `pnpm typecheck` clean, `pnpm lint` clean (0 errors; 6 pre-existing warnings), 378 backend tests pass with 64 new ones. Migration `0030_building_census` applied to staging. Details below. |
| 2026-09-09 | **P2-T1 … P2-T8** | **Phase 2 complete.** `pnpm typecheck` clean, `pnpm lint` clean (0 errors; 6 pre-existing warnings). **The whole suite is green with a database attached: 27 suites, 477 tests, 0 failures** — 427 unit tests plus 50 across the four integration suites, run together. Migration `0031_unit_fields_flaggable` applied to staging. Details below. |
| 2026-09-09 | **P3-T1 … P3-T4** | **Phase 3 frontend half done.** `pnpm typecheck` clean, `pnpm lint` clean (0 errors; the same 6 pre-existing warnings), `next build` clean. **The whole suite is green with a database attached: 27 suites, 485 tests, 0 failures** — the 8 new ones cover the ledger's `list`, which had no coverage at all and turned out to carry three defects. No migration. Details below. |
| 2026-09-09 | **P3-T5 … P4-T4** | **Phases 3 and 4 complete.** `pnpm typecheck` clean, `pnpm lint` clean (0 errors; the same 6 pre-existing warnings), `next build` clean. **The whole suite is green with a database attached: 28 suites, 497 tests, 0 failures** — 12 new, covering unit visits and the census link on a property card. Migration `0032_unit_visits` applied to staging. Details below. |
| 2026-09-10 | **P5-T1 … P5-T5** | **Phase 5 complete — see §10.** Closes the gap Phases 1–4 left: the census could be *pointed at* from a registration and nothing acted on the link, which was a silent under-billing path as well as a blank matrix. Also adds `Building.lifecycleStatus` (migration `0033`, applied to staging), the duplicate-structure guard, and — P5-T5 — **one map marker per censused structure instead of one per parcel**, with the parcel-centroid pin guess removed entirely. `pnpm typecheck` clean, `pnpm lint` clean (0 errors; the same 6 pre-existing warnings), `next build` clean. **29 suites, 526 tests, 0 failures with a database attached.** Subdivision/deed modelling (رقم القسم, مفرز) deliberately deferred — §10.5. |
| 2026-09-10 | **P5-T6** | **Hardening, from a real dev-server log — see §10.7.** Three faults: a genuine 42P01 on staging traced to raw SQL depending on `search_path` behind the transaction pooler (every raw query is now schema-qualified, including the §4.4 advisory-lock key, with a guard test that reads the table list from `schema.prisma`); the dashboard cache never invalidating on `building.changed`, which froze the map's markers for the whole TTL after P5-T5 moved them onto building pins; and `next build` sharing `.next` with a running `next dev` (`pnpm build:check` now isolates it). **30 suites, 0 failures with a database attached.** |
| 2026-09-10 | **P5-T7** | **Reverted P5-T5 — see §10.6.** The staff map already has a census layer drawing a pin per building at its own entrance, so splitting the *registration* markers per structure put a second dot on top of each of them. Registration markers are one per رقم العقار again, at the parcel's point, with every household on the plot under them; `computeSpatialData` reverted with it. Also gave the integration suites' schema build **and teardown** a realistic timeout — a 60s budget for replaying thirty-odd migrations over a remote link was failing whole suites on a slow connection while every test in them passed. |
| 2026-09-10 | **Phase 7** | **See §12.** Prompted by a registration that made no building: the refusal was correct — parcel 403 already held two structures — but a third of the municipality's cards were unlinked in silence. «منشأة جديدة» is now preselected on a confirmed-empty parcel, «بدون ربط» is an explicit answer, and a save that records no occupancy says so first. The editor's مصفوفة الوحدات states what a building already has instead of reading as an empty offer — and stops silently generating six units when an empty shell is edited. عدد الطوابق now caps «إلى الطابق» on both sides. `pnpm typecheck`, `pnpm lint` (0 errors) and `pnpm build:check` clean; **571 unit tests, 0 failures**. **No DB-backed suite run — §12.5.** |
| 2026-09-10 | **Phase 6** | **Register-first creation, and a review of Phases 1–5 — see §11.** Fifteen defects fixed, four of them consequential enough to name here: an unqualified `nextval` that could draw receipt numbers from another municipality's sequence; «حفظ سريع» silently dropping `blanketFlagReason` on every save since P3-T6; a re-delivered offline registration reported as a census *failure*, whose remedy creates an occupancy `endUnclaimed` can never close; and a billing double-count when one citizen holds two مبنى cards on one block. The registration form can now create the structure it names — on an explicit tap, with its units, and **without a pin** (D19 reaffirmed, D24 added). `pnpm typecheck` clean, `pnpm lint` clean (0 errors; the same 6 pre-existing warnings), `pnpm build:check` clean, **571 unit tests across 26 suites, 0 failures**. **No DB-backed suite was run — §11.3.** |
| 2026-09-09 | — | **`pnpm --filter @mechanization/backend build` cannot be run while `pnpm dev` is up**, and this is environmental rather than a code fault. `nest build` copies the Prisma query-engine `.node` binaries into `dist/`, and a backend already serving from `dist/presentation/main` holds them open — Windows refuses the overwrite with `EBUSY`. `scripts/start.mjs`'s `cleanupStaleProcesses()` exists for exactly this and says so. To verify a build independently, emit somewhere else: `pnpm exec tsc -p tsconfig.json --outDir <tmp>` from `apps/backend`, which compiles and emits the whole backend without touching `dist/`. `pnpm typecheck` covers the same ground for correctness. |

### What Phase 1 actually changed

**New files**

| File | What it is |
|---|---|
| `packages/shared-schemas/src/numbering.ts` | `parseFloorLabel`, `formatUnitCode`, `buildingSuffixAt`, `nextBuildingSuffix`, `formatBuildingCode`, `formatFullUnitReference`. Pure, no I/O — the backfill, the Phase 2 service and the Phase 3 browser form all need them and none can import each other's runtime. |
| `apps/backend/.../migrations/0030_building_census/migration.sql` | 6 enums, `SCHEDULED` on `CaseStatus`, 4 tables, the links on 4 existing tables, `Parcel.boundary`, `Registration.blanketFlagReason`, and the unit-count trigger. |
| `apps/backend/src/scripts/backfill-buildings.ts` | P1-T6. Dry run by default; `--apply` writes. |
| `apps/backend/src/scripts/backfill-parcel-boundaries.ts` | **Not in the plan.** See "one addition" below. |
| `apps/backend/src/application/features/buildings/numbering.spec.ts` | 53 tests. The directory is where P2-T2's service will live. |

**Changed** — `enums.ts`, `labels.ts` (ar + en), `case.schema.ts`, `field-flag.schema.ts`,
`property.schema.ts`, `index.ts`, `schema.prisma`, `parcel-geometry.ts`,
`parcel-repository.interface.ts`, `parcel.repository.ts`, `cadastre-import.service.ts`,
`import-parcels.ts`, `field-flags.spec.ts`, `apps/backend/package.json`.

**Two changes outside the plan's scope, both flagged rather than quietly folded in:**

1. **`scripts/db/deploy.mjs`** — `pnpm db:deploy:*` was dead on this machine.
   `spawnSync('pnpm.cmd', args)` throws `EINVAL` on Node ≥ 20.12, which hardened
   `.cmd` execution (CVE-2024-27980); the deploy failed with "Registry migration
   could not start" before touching any database. Fixed by passing one command
   string with `shell: true` and **no** args array — which is also what avoids
   the DEP0190 warning the original comment was written to dodge. Without this
   P1-T3's acceptance criterion could not be run at all.

2. **`backfill-parcel-boundaries.ts`** — P1-T4 makes `cadastre:import` write
   outlines as it rebuilds the parcel table, which serves every municipality
   imported from now on and does nothing for the ones already on file: their rows
   predate the column, and re-importing means finding the survey office's original
   KMZ again. The polygons are not lost — they are in `parcel-polygons.geojson` —
   so this reads that asset and writes them onto the rows. Without it
   `Parcel.boundary` would be null everywhere and P3-T2's "refuse a pin outside
   the parcel" would have nothing to check against.

**Also regenerated:** `apps/frontend/public/tenants/albazourieh/parcel-polygons.geojson`
and `city-boundary.geojson`. The committed copies held 1,798 features from an older
tracer; the current one produces 1,806. Verified the Phase 1 edits are **byte-identical**
to the pre-change code on the same input (both assets), so the difference is
pre-existing drift, not something Phase 1 introduced. Leaving it would have had the
browser and the server disagreeing about parcel outlines — exactly the failure P3-T2
turns on.

### What Phase 2 actually changed

**New files**

| File | What it is |
|---|---|
| `packages/shared-schemas/src/building.schema.ts` | P2-T1. Create/update, unit blueprints, per-unit upsert, damage, occupancy, and the ledger's filter. |
| `apps/backend/.../buildings/building.types.ts` | The census's row shapes. A types module rather than a repository port — see its header for why the service reads Prisma directly. |
| `apps/backend/.../buildings/buildings.service.ts` | P2-T2 + P2-T6. Suffix allocation under an advisory lock, the unit matrix, occupancy, code recomputation, map pins, and the `rollupOf` worst-status ladder. |
| `apps/backend/.../buildings/damage.service.ts` | P2-T3. Append-only, plus the `damageSeverity` ladder the rollup uses. |
| `apps/backend/.../controllers/buildings.controller.ts` | P2-T4. |
| `apps/backend/.../buildings/buildings.spec.ts` | 27 tests — the rollup and damage ladders, and every schema. |
| `apps/backend/.../buildings/buildings.integration.spec.ts` | 18 tests against a real Postgres. Gated on `TEST_DATABASE_URL`, like the ledger and backup suites. |
| `apps/backend/.../citizens/blanket-reason.spec.ts` | 9 tests. P2-T7's acceptance case and its two limits. |
| `apps/backend/.../migrations/0031_unit_fields_flaggable/` | Closes P1-T7's unfinished half. |

**Changed** — `case.schema.ts`, `admin-citizen.schema.ts`, `index.ts`,
`schema.prisma`, `case-repository.interface.ts`, `case.repository.ts`,
`cases.service.ts`, `cases.controller.ts`, `zones.service.ts`,
`dashboard.controller.ts`, `billable-unit.ts`, `fees.service.ts`,
`registration.service.ts`, `registration-repository.interface.ts`,
`registration.repository.ts`, `citizens.service.ts`, `reporting.service.ts`,
`staff.service.ts`, `backup.service.ts`, both modules, `assessment.spec.ts`.

**Three changes outside the task list, all flagged rather than folded in quietly:**

1. **`ZonesService` now calls `recomputeCodesForParcels` on every write.** P2-T2
   asked only for the method. Without a caller it is dead code and the bug it
   exists for stays live: a building's code is `ZONE-PARCEL-SUFFIX` and the zone
   half is resolved from `Zone.parcelNumbers` rather than stored (D13), so
   renaming a sector silently orphans every code printed on a notice under the
   old one. Called on the **union** of the parcels before and after an edit — a
   parcel moved *out* needs rebuilding too, and is no longer in the list to find
   it by. Failures are logged, not thrown: the zone edit has already committed
   and is correct, and reporting a successful save as a failure invites the
   admin to make it twice.

2. **`payment-ledger.integration.spec.ts` got a suite-level timeout.** Running
   the database-backed suites turned up two failures in it, both
   `Exceeded timeout of 5000 ms` — jest's default is a budget for a local
   socket, and **there is no local Postgres in this project**: `TARGETS.local`
   points at hosted staging, so a reversal test doing four round trips overran
   it. Pre-existing and nothing to do with Phase 2 — the same spec's `beforeAll`
   already carried a 60s timeout and its `it`s did not, and the backup suite
   sets 60s on every test for exactly this reason. Fixed with one
   `jest.setTimeout(60_000)`, matching what `buildings.integration.spec.ts`
   does.

   > **If the DB-backed suites ever fail together again, read this first.**
   > They did, during Phase 2, and the cause was not what it looked like. Every
   > suite passed alone; two passed together; all three "failed to run". It was
   > timeout pressure, not a defect and not a connection cap — the buildings
   > suite took **239s in the failing run and 70s in the passing one**, against
   > the same hosted database. Two things were inflating it: source files being
   > edited while jest was running, and the ledger timeout above still being
   > unfixed. With both settled, all three pass together (42/42).
   >
   > **Both standing risks noted here have since been closed.**
   >
   > *Connection pooling.* All three specs now build their client through
   > `tenantTestClient`, which pins `connection_limit=5`. They previously used
   > `TEST_DATABASE_URL` raw — the direct, session-mode string, carrying no
   > limit — so Prisma fell back to `num_cpus * 2 + 1`, seventeen session
   > connections per suite against hosted staging.
   >
   > **Not 1**, which is the obvious number and would have quietly gutted the
   > suite: half the reason these specs need a real Postgres is to prove that
   > simultaneous writers are serialised *by the database* (the advisory lock
   > behind suffix allocation, the row lock behind the ledger). Prisma queues
   > transactions when its pool is exhausted, so a pool of one serialises them
   > in the client and every such test passes without ever contending. Five
   > leaves the largest of them — six concurrent creates — genuinely fighting
   > over the lock.
   >
   > *And one that is neither of the above.* A later full run had the ledger and
   > backup suites fail with `Can't reach database server` and `Connection
   > terminated unexpectedly`, the ledger taking **201s against its usual ~41s**.
   > That is the hosted pooler dropping connections, not a defect: the same two
   > suites passed on an immediate retry, unchanged. `TEST_DATABASE_URL` is the
   > *session* pooler (`…pooler.supabase.com:5432`), which is shared with
   > everything else pointed at staging and is entitled to refuse. If these
   > suites fail with a connectivity error rather than an assertion, re-run
   > before changing anything — and note the durations, because a suite that is
   > five times slower than usual is reporting the network, not the code.
   >
   > *Per-test cleanup.* `buildings.integration.spec.ts` no longer wipes seven
   > tables before each test; the three assertions that needed a clean table are
   > scoped to the rows their own test created, which is the better assertion
   > anyway — a test that passes only while it is alone in the file is one
   > refactor from lying. Worth recording honestly: the predicted speed-up did
   > **not** materialise (72s before and after). `deleteMany` against near-empty
   > tables is cheap, and the suite's cost is round-trip latency in the tests'
   > own work. The change was worth making for independence, not for time.

3. **`backup.service.ts` gained the census tables and `case`.** Their absence
   was not a missing feature, it was silent data loss:
   `unit_occupancies.citizenId` cascades from `users`, and a restore deletes and
   rewrites every user — so it destroyed every record of who lives where and
   then did not put it back. `case` has had the same hole since 0027 and is
   fixed here rather than separately, because a case now points at a building, a
   unit and a damage assessment and cannot be ordered correctly except alongside
   them. Verified with the existing backup round-trip suite against a real
   database.

### What Phase 3 changed so far (P3-T1 … P3-T4)

**New files**

| File | What it is |
|---|---|
| `apps/frontend/components/admin/building-editor-dialog.tsx` | P3-T2. Parcel field → debounced lookup of the outline, the sector, the taken suffixes and the cadastre; live code preview badged «مؤقت»; structure type, name, `postedNumber`, floors, notes; a satellite pin picker drawing the parcel outline; and the blueprint generator in both its shapes. |
| `apps/frontend/components/admin/building-unit-matrix-drawer.tsx` | P3-T3. Floors top-down, a cell per unit with its badge, and the selected unit, which since FX-31 (D3-708) is the matrix's own `units/unit-action-panel.tsx` with the writes of `units/use-unit-writes.ts` — the same actions for the same roles, without «تعديل عرض الوحدة» (the drawer draws no grid) and with the unit's area — plus building-level damage, the condition log, and ending a tenancy. |
| `apps/frontend/app/[tenant]/[locale]/[adminPath]/(protected)/buildings/page.tsx` | P3-T4. The ledger: four KPI tiles, five composing filters, a server-paginated table, and the two dialogs above. |

**Changed** — `apps/frontend/lib/api-client.ts` (P3-T1), `lib/map-geometry.ts`,
`components/admin/nav.ts`, and on the backend `buildings.service.ts`,
`building.types.ts`, `buildings.integration.spec.ts`.

#### P3-T1 — what the client speaks

Every census shape, with `Date`s typed as the ISO strings JSON actually
delivers, plus fetchers for all eleven endpoints. `CaseSummary` gained
`caseType`, `buildingId`/`buildingCode`, `unitId`/`unitCode`,
`damageAssessmentId` and `scheduledRevisitAt`; its `status` widened to include
`SCHEDULED`; and `getCases` now takes the three census filters. One addition
beyond the task: **`getZoneParcelIndex`**, built from the sector list plus one
read per sector and cached five minutes. There is no parcel→sector endpoint to
ask (D13), and the zone half of `ZONE-PARCEL-SUFFIX` is the only part of a code
the editor cannot derive from what it already has.

#### P3-T2 — the pin is refused, not warned about

`pointInGeometry` in `lib/map-geometry.ts` is even-odd ray casting, planar
rather than geodesic: over a parcel a few hundred metres across the difference
is far below the survey's own precision, and this runs on every drag of a
marker. It handles a `Polygon`'s holes and a `MultiPolygon`'s several pieces —
six of this cadastre's parcels were surveyed as disconnected fragments.

Three decisions inside it worth keeping:

- **A parcel with no traced outline is "unverifiable", not "outside".** About
  1.4% of parcels here are faces the tracer could not close. Refusing every
  building on them would make them permanently uncensusable over a gap in the
  geometry, so the map says so plainly and the check stands down.
- **The auto-filled entrance is a bounding-box centre, tested before it is
  offered.** A true area centroid falls outside an L-shaped parcel, and a pin
  the form's own check then refuses is worse than no pin at all.
- **A pin belongs to the parcel it was placed on** (`pinParcelRef`). Correct the
  parcel from 1042 to 1043 and the dot left behind is the neighbour's entrance —
  it is replaced, not kept.

Mapbox is imported inside the picker's effect rather than at the top of the
module. The dialog therefore renders on the server and `/buildings` first-loads
at 254 kB with the map bundle fetched only by someone who opened the form.

**Acceptance met:** a 3-floor / 6-unit building is `fromFloor 0, toFloor 2,
unitsPerFloor 2` — the form's own defaults, and the count is stated before it
is committed. The shell is created first and the matrix generated second, on
purpose: a mistyped blueprint must not cost the officer the building, and
`generateUnits` is idempotent per floor so it can simply be run again.

#### P3-T3 — the grid is the point

A list of units sorted by code says nothing a table could not; a floor-by-floor
elevation says *where the gaps are*, which is the shape of the next visit.
Occupancy outranks survey status on a cell badge because the occupant's name is
the most useful thing the cell can carry, and «غير ممسوحة» is left untinted
rather than amber — on a freshly generated matrix every cell is that, and a wall
of amber says nothing.

Two side effects are deliberate and narrow:

- **Marking vacant** sets `surveyStatus: VACANT_CONFIRMED` *and*
  `unitStatus: VACANT`. They answer different questions and the officer answered
  both.
- **Logging an `UNIT_UNREACHABLE` case** lifts a `NOT_SURVEYED` unit to
  `VISITED_NO_ANSWER`, and only from that one state. A unit already carrying a
  finding — vacant, demolished, refused — keeps it; a contradiction is for a
  person to resolve, not for a side effect to overwrite. This mirrors the rule
  `recordOccupancy` already applies server-side.

`casesResolved` is surfaced in the toast rather than absorbed, for the reason
§5 gives: silently closing someone else's dispatch item is how a case list stops
being believed.

#### P3-T4 — and the three backend gaps it exposed

The ledger is server-paginated with five composing filters and four tiles. The
tiles are computed by the server over the whole filtered predicate, not the page
— a tile that quietly described the first twenty-five rows would read as a
statement about the municipality and be one about the pagination.

Building it turned up **three defects in P2-T2's `list`, all fixed here and all
flagged rather than folded in quietly.** Each one blocked P3-T4's stated
acceptance, so none of them could be left for later:

1. **The sector filter did nothing.** `buildingFilterSchema` has accepted
   `zoneId` since P2-T1, but `BuildingListFilter` carries `parcelNumbers` and
   `buildWhere` never read `zoneId` — and TypeScript let the extra property
   through, because the controller passes a variable rather than an object
   literal. «القطاعات» was a select that returned the unfiltered census.
   `buildWhere` now expands the sector into its parcels (D13 leaves no column to
   filter on) and **ANDs** the clause rather than assigning it, so a sector and
   an explicit parcel narrow each other instead of one silently winning. A
   sector owning no parcels matches nothing, which is the true answer.

2. **The damage filter was applied to the page after it came back.** So it
   filtered *within* the page: a hundred-row page holding four unsafe buildings
   showed four rows beneath a total in the thousands, and page two showed four
   different ones beneath the same number. It is now resolved into the `WHERE`,
   so `total`, the rows and the tiles describe one set.

   > **This is the one a test caught rather than a reading.** The first version
   > of the fix removed the post-page filter and added the summary count without
   > adding the predicate — `damageLevel` then matched *everything*, silently,
   > and both typecheck and the whole unit suite stayed green. It failed on
   > `filters on the current damage level, and narrows total with it` the first
   > time that spec ran.

3. **The ledger had no damage column and no sector column to show.** `list` now
   returns `zoneCode`, `zoneName` and `damageLevel` per row (`BuildingLedgerRow`)
   and a `CensusSummary` beside them, resolved once per page by `zonesOfParcels`
   — one read of the sector table rather than one per row, since
   `Zone.parcelNumbers` is an array column that cannot be joined.

**`buildingIdsAtCurrentLevel` is composed from `currentDamageLevels`, not
written again.** It was a hand-written `DISTINCT ON` first, and that was the
wrong instinct: "the current level" is a query that already exists and is
already proved against a real Postgres, and a second copy of it would agree with
the first until somebody changed one — after which the one that lied is the one
a damage figure is read off. The cost is one extra round trip to collect the
candidates, bounded by the number of buildings anyone has *assessed* rather than
by the census.

**One more thing worth stating, because the natural reading is the other one:**
a survey-status filter selects buildings with **at least one** unit in that
state, not buildings entirely in it — one unanswered flat is what sends an
officer back and must not hide behind eleven surveyed ones (D11). The page says
so under the table whenever that filter is on.

#### Also changed, and why

- **`components/admin/nav.ts`** gained «سجل المباني» between the map and the
  sectors — the census is what the map draws pins from and what a sector is
  ultimately a count of. Open to all seven staff roles, matching
  `BuildingsController`'s read set: a collector needs a building's code to find
  a door as much as an inspector needs it to survey one. Without this the page
  existed at a URL nothing linked to, and `canAccessPath` would have treated it
  as a 404-shaped unknown rather than a section.
- **Two text filters are debounced (350 ms)** — the ledger's parcel box and the
  editor's parcel field. A select fires once per decision; a text field fires per
  keystroke, and «1042» typed at speed is four lookups of which three are about
  parcels 1, 10 and 104. In the editor those three would each briefly paint a
  code and a boundary for the wrong plot.

#### What is not covered

There is **no test runner in `apps/frontend`** — no jest, no vitest, no spec
files anywhere under it. So `pointInGeometry`, `geometryBounds` and
`geometryCenter` ship with no unit tests, and they are pure functions that
deserve them. Standing up a frontend test setup is its own task and was not
folded into this one; the eight new backend tests cover the ledger's server
half, and the three components were verified by `tsc`, `eslint` and a production
build only.

### What P3-T5 … P4-T4 changed

**New files**

| File | What it is |
|---|---|
| `apps/frontend/components/admin/building-map-layer.ts` | P3-T5's three channels, the parcel rollup, and the six structure icons — pure functions of the pins, kept out of `fullscreen-map.tsx`'s 1,900 lines. |
| `apps/frontend/components/admin/building-unit-picker.tsx` | P3-T6. Ties one property card to a censused structure, and lets the officer tick which of its flats this citizen holds. |
| `apps/frontend/components/admin/quick-save-dialog.tsx` | P3-T6's «حفظ سريع / بيانات ناقصة» — five presets and the three limits stated where the decision is made. |
| `apps/frontend/components/admin/building-queue-notice.tsx` | P3-T8's provisional-code strip and the post-sync reconciliation notice. |
| `apps/backend/.../migrations/0032_unit_visits/` | P4-T1's table and P4-T4's `councilDecisionRef`. Applied to staging. |
| `apps/backend/.../citizens/census-link.spec.ts` | 7 tests on the field most likely to be lost silently — see P3-T6 below. |

**Changed** — frontend: `fullscreen-map.tsx`, `citizen-form.tsx`, `citizen-editor.tsx`,
`property-card.tsx`, `building-unit-matrix-drawer.tsx`, `building-editor-dialog.tsx`,
`payment-receipt.tsx`, `settings/profile-section.tsx`, `cases/page.tsx`,
`buildings/page.tsx`, `map/page.tsx`, `citizens/new/page.tsx`, `citizens/[citizenId]/page.tsx`,
`fees/page.tsx`, `fees/payments/[paymentId]/settle/page.tsx`, `lib/api-client.ts`,
`lib/csv.ts`, `lib/offline-db.ts`, `lib/offline-sync.ts`, `lib/settings-i18n.ts`.
Backend: `schema.prisma`, `buildings.service.ts`, `building.types.ts`,
`buildings.controller.ts`, `citizens.service.ts`, `reporting.service.ts`,
`fees.service.ts`, `backup.service.ts`, `registration.repository.ts`,
`property-entry.entity.ts`, `buildings.integration.spec.ts`. Shared:
`property.schema.ts`, `admin-citizen.schema.ts`, `building.schema.ts`, `fee.schema.ts`.

#### P3-T5 — why three layers rather than one styled dot

The plan asks for icon, fill and ring as separate channels, and they are three
Mapbox layers over one source rather than one cleverly styled layer. That is
what makes them independent: a building can be **fully surveyed and unsafe to
enter**, and a reader has to see both facts at once. Collapsing them into a
single paint expression would force a precedence between two things that do not
have one.

Four decisions inside it:

- **The icons are drawn on a canvas at runtime**, not glyphs in a `text-field`.
  `icon-image` needs an image, and the tempting alternative — a box-drawing
  character in Mapbox's hosted font — renders *nothing at all* where the glyph
  is missing, silently. A purely visual channel is the one that can least afford
  that failure mode, so the browser that will display the icon also draws it.
- **No ring means nobody has assessed it**, and that is not the same statement
  as `NOT_AFFECTED`. Unassessed draws `rgba(0,0,0,0)`; a grey ring would be
  indistinguishable from `UNCLASSIFIED`, which means somebody looked and could
  not classify it.
- **The parcel aggregate takes the worst status, not the majority** — D11 one
  level up. A parcel with one unsurveyed block and two finished ones is a parcel
  somebody has to go back to. Clicking it zooms past the split point rather than
  opening anything: the only reason it is one dot is that its entrances overlap
  at that zoom, and the officer's next question is which of them they meant.
- **The layer is off by default and fetched on demand.** The map is opened far
  more often to find a citizen than to read the census, and this is a second
  full request beside the registered parcels.

`BUILDING_ZOOM` is 16.5 rather than a round number: it is the zoom at which two
entrances on one parcel stop overlapping at this cadastre's plot sizes.

#### P3-T6 — the link the whole census turns on, and where it is lost

Registering "into a specific unit" needed a column path that did not exist. The
tables have carried `PropertyEntry.buildingId` and `BuildingUnit.unitId` since
migration 0030 (§3.7), and P2-T8 flipped billing to prefer the canonical `Unit`
where linked — but **nothing could set the link**. The backfill wrote it for
cards filed before the UI existed, and every card filed since arrived with it
null. So the field was threaded through all six layers: `property.schema.ts` →
`admin-citizen.schema.ts` → the `PropertyEntry` entity → the repository → the
citizens service → back out through `getCitizenForm`.

**The last of those is the one that would have been forgotten.** Without
`buildingId` travelling *back* to the edit form, an officer correcting a phone
number would re-submit the card with no link, and the connection a colleague
made from the matrix would be gone — taking `Unit`'s authority over the row with
it, which is what a bill is computed from. A destructive edit that looks like a
successful save.

**Where a link is refused, and why it is a removal rather than an error.**
`branchFieldsOnly` keeps only the fields a card's نوع العقار declares, so
`buildingId` is listed for BUILDING and HOUSE and silently dropped on أرض and
خيمة — land has nothing standing on it, and a tent stays a bare card (Q2). A
client that sent one is confused rather than malicious, so the right answer is a
card with no link, not a rejected registration.

> **`census-link.spec.ts` exists because that drop is silent.** A key
> `branchFieldsOnly` does not list produces no error and no complaint — just a
> registration that arrives with no link and a census that quietly never learns
> who lives in the building. Seven tests: the link surviving on both types that
> can carry one, `unitId` surviving on each unit line, the removal on the two
> types that cannot, absence when no link was picked, and a refusal of the
> printed *code* in the id's place (D9 — the UUID is the identity).

**The picker never picks flats on the citizen's behalf.** Nothing is ticked by
default, and that is P2-T8's first wrong attempt stated as a UI rule: a
twelve-flat matrix says nothing about whether this person holds one of them or
twelve. A unit that already has a current occupant gets an amber dot rather than
being disabled — co-ownership and an owner abroad with a tenant in the flat are
both ordinary (D2).

**Quick save** sends `blanketFlagReason`, which the server has accepted since
P2-T7 and nothing sent. Offered on **create only**: a blanket reason on an edit
would excuse gaps in a record that has already been reviewed once, which is a
different and much worse claim. The dialog states the three limits — it cannot
supply a name or a discriminator, and it cannot excuse a value that was entered
and is wrong — because an officer about to use it needs to know what it will not
cover, and a quick save that still fails closes the dialog so they can read the
complaint.

#### P3-T7 — tabs as a work queue, not a copy of the enum

Each tab groups the case types an officer does the *same thing* about: a locked
door and a flat somebody thinks is empty are both «إعادة زيارة»; a refusal and
an ownership dispute both need a person with authority. One tab per `CaseType`
would have been a second rendering of the enum with no decision in it.

Filtering is client-side, deliberately. `GET /cases` has no pagination, and the
conversion strip above the table is computed over *every* resolved case ever —
narrowing the request would quietly change what that number claims from "the
register's conversion rate" to "this tab's", in the same words.

The status control is a **cycle**, `OPEN → SCHEDULED → RESOLVED → OPEN`, not
three buttons: it is one control in a table row, and that is the order a case
actually travels. The label always names where the tap *goes*, never where the
case is.

#### P3-T8 — the queue, and the code that changes underneath an officer

`DB_VERSION` goes to **2**. The file's own note says to bump it only for
something IndexedDB has to know about — a new object store is exactly that — and
the upgrade is written as "create what is missing" rather than switching on
`oldVersion`, so a device that has never opened the app and one carrying thirty
queued registrations take the same tested path.

**Buildings drain before registrations**, and that ordering is the whole reason
they are two stores rather than one. A queued registration may carry the
`buildingId` of a building that is also still queued; the id only becomes a row
when that building lands.

§4.4's reconciliation is the part worth reading. A delivered building whose code
did **not** change is simply removed — there is nothing to tell anyone. One whose
code *did* change is **kept**, marked `reconciled`, until a person dismisses it:
an officer who wrote `A-1042-A` on a form in somebody's stairwell has to be told
it became `A-1042-B`, and a notice that vanished with the tab would not tell
them. Only *creations* queue; an edit needs the row it is editing, and queueing
one would be a patch against a version the device cannot see.

> **Not verified end to end here.** The airplane-mode → reconnect → reconciled
> path is implemented and typechecks, but it needs two officers on one parcel
> and a real disconnection to exercise; it has not been run. The server half it
> depends on — suffix re-allocation under an advisory lock, and `reconciled` in
> the create response — *is* covered, by the six-simultaneous-creates test from
> P2-T2.

#### P4-T1 — `outcome` reuses `SurveyStatus`, and one action records two facts

A fourth vocabulary beside `SurveyStatus` is the trap D15 names, and every state
a *visit* can produce is already in it. The single value that is not a visit
outcome is `NOT_SURVEYED` — it means nobody went — and the schema refuses it.

Logging a visit **sets** the unit's status to the outcome. Two facts, one action,
because an officer who has just stood at a door knows both, and asking them to
say it twice is how a unit ends up reading «مكتملة» with no visit behind it. The
status is *set*, not merged, which is the difference from `recordOccupancy`'s
narrow lift: that is a side effect of another action, this is an officer stating
a finding directly, and a finding replaces the previous one.

`officerId` is `SetNull`, not cascade. A visit is a thing that happened and stays
true after the officer leaves the municipality — cascading it away would delete
the evidence that a door was tried, which is exactly what a resident disputing a
notice asks to see. Five tests cover this, including deleting the officer.

The cell shows the **count**, not the status, because D10's distinction is
invisible in the status: three fruitless visits and one both read
`VISITED_NO_ANSWER`. `get()` returns at most ten visit rows per unit but an
uncapped `_count` — the count is the number that matters and a forty-flat
building must not carry four hundred rows.

#### P4-T2 — the panel says which part of the structure each row is about

The newest row is badged «الحالي» and every row names its target — «المبنى
بكامله» or the unit code. Without that, "top three floors gone, ground floor shop
still trading" reads as a contradiction rather than as two facts about one
building. The repaired-building case was already covered by P2-T3's
`keeps the repair without losing the collapse`.

#### P4-T3 — the export

`csvCell` and `buildCsv` are new in `lib/csv.ts`; the existing `escapeCell`
quotes only when it must and has **no formula-injection guard**, which is fine
for a template of the system's own column headers and not fine for an export of
text people typed. The new one is deliberately identical to `csvCell` in
`reporting.service.ts` — two copies rather than a shared module, because they
live in packages with no dependency between them, and a third would be the
moment to move it into shared-schemas.

It exports **what the filters currently select** — not the page, not the whole
register — by paging the same endpoint the table reads, so the two cannot
disagree about what matches. `EXPORT_CEILING` is 10,000: roughly five times the
largest honest answer for a municipality with 1,825 parcels, so a run that hits
it is reporting a data problem rather than a big town.

> **Verified by running it.** There is no frontend test runner, so `buildCsv`
> was compiled and executed directly: the output starts with a UTF-8 BOM (Excel
> reads Arabic rather than `Ø§Ù„Ø­ÙŠ`), `=cmd|calc`, `@SUM(A1)` and a leading
> `-5` are all prefixed with `'`, embedded quotes are doubled, and a cell
> containing a comma is quoted.

#### P4-T4 — the notice says where its code comes from

`councilDecisionRef` is optional, and §7 Q1 is why: internal cadastral indexing
and parcel-linked building numbering is an administrative and fiscal survey
power the municipality already holds, so the codes are valid without a decree.
The receipt footer says something either way — with a decision on file it cites
the decision, without one it cites the municipal survey authority — and prints
nothing at all when the card carries no code.

The notice prints the building code **and** the posted number, never one (D14):
where the register says `A-1042-B` and the door says `12`, the collector in the
street trusts the paint, and a notice with only our code sends them looking for
a building nobody calls by that name.

#### Two things outside the task list, both flagged

1. **`unitVisit` was added to `backup.service.ts`'s `TABLE_ORDER`.** The same
   silent data loss Phase 2 found and fixed for the census block:
   `unit_visits.officerId` references a `users` row, and a restore deletes and
   rewrites every user. Left out, a restore would erase the municipality's
   record of every door that was tried.

2. **The citizen profile now carries `buildingCode` / `buildingPostedNumber` and
   each unit line's `unitCode`.** P4-T4 asks for them on a notice and the
   receipt reads the profile; without this there was nothing to print. Added to
   the existing `select` rather than as a second query.

#### What is not covered

- **Still no test runner in `apps/frontend`.** The three new components, the map
  layer module and the offline queue ship verified by `tsc`, `eslint` and a
  production build only. `buildCsv` was executed directly (above) because its
  acceptance criterion is about bytes; the rest were not.
- **The offline round trip has not been exercised** — see the note under P3-T8.
- **`logVisit` has no unit-level test**, only integration ones. That is the right
  place for it: the count, the status change and the `SetNull` on the officer are
  all claims about the database.

### The API surface, as it now stands

Everything the census offers, wrapped by `lib/api-client.ts`:

| What the UI needs | Endpoint |
|---|---|
| Census ledger, filters composed | `GET /t/:slug/buildings` |
| One building + its unit matrix + occupants | `GET /t/:slug/buildings/:id` |
| Damage history + current level | `GET /t/:slug/buildings/:id/damage` |
| Create / edit a building | `POST /t/:slug/buildings`; an edit is the editor's `POST /t/:slug/buildings/:id/matrix-save` (the `PATCH` with no client went in DEAD-17) |
| Fill a matrix from a blueprint | `POST /t/:slug/buildings/:id/units/generate` |
| Add / correct one unit | `POST /t/:slug/buildings/:id/units`, `PATCH /t/:slug/buildings/units/:unitId` |
| Register an occupant (auto-closes cases) | `POST /t/:slug/buildings/occupancies` |
| End a tenancy | `PATCH /t/:slug/buildings/occupancies/:id/end` |
| Record damage | `POST /t/:slug/buildings/damage` |
| Log a visit (moves the unit too) | `POST /t/:slug/buildings/visits` |
| Map pins with rollups | `GET /t/:slug/dashboard/map/buildings` |
| Cases by type / building / unit | `GET /t/:slug/cases?caseType=&buildingId=&unitId=` |

Three things the frontend must respect, all already enforced server-side:

- **`create` returns `{ building, reconciled, deduplicated }`.** `reconciled: true`
  means the provisional suffix the phone was showing is not the one it got —
  P3-T8's post-sync notice reads that, and an officer who is not told will keep
  quoting a code that no longer exists.
- **`recordOccupancy` returns `casesResolved`.** Silently closing someone else's
  case is how a dispatch list stops being believed.
- **A per-unit «غير مؤكَّد» control is now safe to ship** (migration 0031).

---

## 7. Open questions — resolved 2026-09-09

All five were answered before Phase 1 began. Kept in full rather than deleted:
each one is a decision with a reason, and the reason is what a later session
needs when someone proposes the opposite.

| # | Question | Answer |
|---|---|---|
| **Q1** | Has the council issued a **قرار مجلس بلدي** adopting this numbering? | **Not yet, and it does not block anything.** Naming public roads and squares needs a council decree (*Decreto-Law 118/1977*), but internal cadastral indexing and parcel-linked building numbering is an administrative and fiscal survey power (*أعمال المسح والتخمين البلدي*) already within municipal executive competence. Treat `ZONE-PARCEL-SUFFIX` as the municipality's internal cadastral survey identifier (الرمز الإحصائي والمسحي للعقار والمبنى). **P4-T4:** let the municipality optionally record `councilDecisionRef` (تاريخ ورقم قرار المجلس البلدي) in `SystemSettings`; with none entered, notices and exports cite the municipal survey authority. |
| **Q2** | Do tents get `Building`/`Unit` rows, or stay bare `PropertyEntry` cards? | **They stay bare `PropertyEntry` cards, and are not backfilled.** Tents (خيم ومآوٍ مؤقتة) have no permanent cadastral footprint, no fixed entrance coordinate and no floor matrix, and they shift across agricultural plots by season. Dummy single-unit shells for each would corrupt building-density statistics, the structural inventory and the war-damage metrics. `TENT_SHELTER` is kept in `StructureType` for the one case that is different: an inspector deliberately mapping a whole settlement or shelter cluster as one entity on a parcel. |
| **Q3** | Is this municipality covered by **NavLeb**? | **No.** NavLeb's 2013 rollout concentrated on Greater Beirut and parts of Mount Lebanon (Metn, Baabda, Keserwan). Albazourieh — البازورية, Tyre District, South Lebanon — was never surveyed or plaqued, and nor were most southern, northern and Bekaa towns. The cadastre-anchored code is therefore the sole uncontested municipal standard. A future Mount Lebanon tenant that *does* have NavLeb plaques records that number in `postedNumber`, which preserves both references without conflict. |
| **Q4** | Is the building code going on **printed receipts** in this release? | **No — deferred to P4-T4.** Receipts (`وصل جباية رسمي`, `payment-receipt.tsx`) currently print the deed parcel number and the citizen reference. Printing building codes now would risk putting a *provisional* offline code (`A-1042-A مؤقت`) into a citizen's hands before the server reconciled it, which compromises the paper's legal standing. P4-T4 adds it once Phase 2 authority and Phase 3 reconciliation are in place, guarded: `if (isProvisional) fall back to parcelNumber`. |
| **Q5** | Confirm the suffix direction rule. | **Confirmed.** Suffix `A` is the structure closest to the primary street frontage / main entrance; `B, C, D…` (skipping `I` and `O`) follow a **clockwise** perimeter sweep of the parcel. Matches Lebanese and UN-Habitat/Cadastre field survey practice, and — the actual requirement — makes two surveyors mapping the same parcel independently produce identical codes. |

---

## 8. Explicitly rejected

Recorded so they are not re-proposed:

- ❌ `ownerCitizenId` / `occupantCitizenId` scalar FKs on the unit → use `UnitOccupancy` (D2).
- ❌ `warDamageStatus` as a mutable enum on `Building` → use `DamageAssessment` (D3).
- ❌ `UNDER_CONSTRUCTION` as a damage level (D5).
- ❌ `WAR_DAMAGE` as a `CaseType` (D6).
- ❌ `zoneId` column on `Building` (D13).
- ❌ Concatenated codes like `A1B2` — ambiguous without delimiters (D7).
- ❌ Rewriting `citizen-form.tsx` from scratch — it would destroy `flaggedFields`,
  `clientSubmissionId` idempotency, the `Case` bridge, and the offline queue. The
  missing piece was a table, not a UI.
- ❌ `turf.polygonize` for cadastre geometry — crashes on this input.
- ❌ Blanket reason *replacing* per-field flags (D12).

---

## 9. Research basis

**Identifier vs address (the core lesson).** UK [UPRN](https://www.geoplace.co.uk/addresses-streets/location-data/the-uprn):
a permanent opaque identifier that stays with the property even when the address changes.
Netherlands [BAG](https://www.voseno.com/blog/understanding-bag-dutch-address-system)
([catalogue](https://geonovum.github.io/bag-IMBAG/)) separates *pand* (building),
*verblijfsobject* (unit) and *nummeraanduiding* (address label) as three linked objects
— which is why D1/D2/D9 are shaped the way they are.

**Numbering schemes.** Sequential odd/even; **metric** (number = metres from street
start) and **decametric**, from the World Bank
[*Street Addressing and the Management of Cities*](https://openknowledge.worldbank.org/server/api/core/bitstreams/4f9d3d73-301d-53b5-8573-493bb2850c55/content)
([summary](https://web.mit.edu/urbanupgrading/upgrading/issues-tools/tools/street-addressing.html));
[block-and-lot parcel identifiers](https://medium.com/parcels-and-land-records/types-of-parcel-identifier-systems-4d458bce7581)
incl. [NYC BBL](https://en.wikipedia.org/wiki/Borough,_Block_and_Lot). Skipping `I`/`O`
and floor-based unit numbering follow institutional numbering standards such as
[Georgia Tech's](https://facilities.gatech.edu/sites/default/files/2023-01/RoomNumbering.pdf).

**Lebanon.** No unified national addressing; [NavLeb's standard was approved in 2013](https://www.beirut.com/en/44330/finally-official-street-addresses-exist-in-lebanon/)
and rolled out municipality-by-municipality (~40 towns). What every municipality does have
is the cadastre — [cadastral zones are the 4th administrative level](https://www.opendatalebanon.org/job/lebanon-cadastral-name-and-pcodes/),
and [Beirut Urban Lab's basemap](https://beiruturbanlab.com/en/Details/666) shows the
building-footprint + lot-number structure. Naming streets and public buildings is a
municipal council competence per the [دليلك للعمل البلدي](https://nclw.gov.lb/wp-content/uploads/2023/05/2023_NCLW_%D8%AF%D9%84%D9%8A%D9%84%D9%83-%D9%84%D9%84%D8%B9%D9%85%D9%84-%D8%A7%D9%84%D8%A8%D9%84%D8%AF%D9%8A.pdf)
(hence Q1). The regional formal precedent for a naming-and-numbering programme is the
[Palestinian MoLG manual](https://www.molg.pna.ps/uploads/files/dalel_867ab37a01824c039cfead69200a7c77.pdf).

**Damage scale (D4).** UN-Habitat rapid building-level assessments:
[Beirut Municipality](https://unhabitat.org/beirut-port-explosions-response-beirut-municipality-rapid-building-level-damage-assessment)
(total collapse / unsafe–evacuate / restricted use / safe–minor damage / unclassified),
[Bourj Hammoud](https://unhabitat.org/beirut-port-explosions-response-bourj-hammoud-municipality-rapid-building-level-damage-assessment),
and the national [Building Destruction and Debris Quantities Assessment](https://unhabitat.org/BDDQA-Lebanon).

---

## 10. Phase 5 — closing the loop (2026-09-10)

Phases 1–4 built the census and taught the registration form to *point at* it.
What none of them built is anything that **acts on the link when a registration
arrives**. This phase is that, plus the two structural gaps the same
investigation surfaced.

| ID | Task | Result |
|---|---|---|
| P5-T1 | `CensusSyncService` — a registration completes the census: occupancy, survey status, visit, case resolution, building name | ✅ 16 integration tests. Called from both `CitizensService.create` and `.update`. |
| P5-T2 | `Building.lifecycleStatus` — the third axis, excluded from the survey denominator | ✅ Migration `0033`, applied to staging. Ledger filter, map channel, CSV column, 3 tests. |
| P5-T3 | Duplicate-structure guard on `create`, refused server-side with the candidates attached | ✅ 6 tests, including the ordering against offline deduplication. |
| P5-T4 | The stacked-pin fix: no centroid default for the second structure on a parcel | ✅ Editor. See §10.4. |
| P5-T5 | Split the registration markers per censused structure | ↩︎ **Reverted by P5-T7** — the census layer already draws a pin per building, so this duplicated it. See §10.6. |
| P5-T6 | Raw SQL schema-qualified (a real 42P01 on staging), census cache invalidation, and build isolation | ✅ Guard test over every backend source; `build:check`. See §10.7. |
| P5-T7 | Registration markers back to **one dot per رقم العقار**; `computeSpatialData` reverted with it | ✅ 2 integration tests asserting the aggregation. See §10.6. |

**Verification:** `pnpm typecheck` clean, `pnpm lint` clean (0 errors; the same 6
pre-existing warnings), `pnpm build:check` clean. **30 suites, 647 tests, 0
failures with a database attached** — up from 497, with all five integration
suites run.

> Run the DB-backed suites **one at a time**. They drop and rebuild fixed schema
> names (`tenant_census_spec`, `tenant_ledger_spec`, …) on a shared database, so
> two concurrent `jest` invocations — or a run started while another is still
> going — will stomp on each other and produce failures that belong to neither.

### 10.1 P5-T1 — the write path that was never built

**The symptom.** An officer taps «تسجيل أسرة في هذه الوحدة» on flat 001, fills
the form, saves. Afterwards: the matrix still shows the flat empty, the unit
still reads «غير ممسوحة», `unitsSurveyed` is still 0, the map pin is still
coloured unvisited, and the حالة that sent them there is still open.

**The cause.** `registration.repository.ts` wrote `buildingId` and `unitId` onto
the rows and stopped. `unitOccupancy.create` existed in exactly two places in the
backend — `OccupancyWritesService.recordOccupancy` (the matrix's own form) and
`backfill-buildings.ts`. The registration path called neither.

**It was a billing fault, not a display one.** P2-T8's `heldThroughOccupancy`
bills a مبنى card carrying no unit rows *from `UnitOccupancy`* — the only
per-citizen table that can answer which flats a person holds. Registration never
wrote to it, so that path resolved to an empty list and the citizen went unbilled
with no complaint anywhere.

**What P3-T6's ✅ actually proved.** `census-link.spec.ts` asserts the link
survives `branchFieldsOnly` on its way through the submission schema. That was
the right test at the wrong altitude: the fields arrived, were stored, and
nothing read them. Everything downstream of validation was untested.

**Design decisions worth keeping:**

- **After the transaction, never inside it.** A census hiccup must not cost a
  municipality a registration. `syncQuietly` logs and returns `null`; the API
  response carries it so the form can say «تم الحفظ دون الربط بسجل المباني».
- **Reads committed rows rather than taking them as an argument.** The caller's
  draft has been through domain construction and flag-stripping; the stored row
  is the only version worth acting on. It also means create and edit — which
  build their property rows quite differently — pass nothing but an id.
- **Idempotent.** Every write is an upsert or a narrowed `updateMany`, so a
  replayed offline submission produces the same census as the first delivery.
- **A visit is logged only when the occupancy is *new*.** Correcting a phone
  number a week later is not a second doorstep, and a «٣ محاولات» count that
  rises when somebody opens a form is a count nobody can dispatch against.
- **`endUnclaimed` is scoped to this `registrationId`.** Unticking a flat ends
  the spell (D2 — ended, never deleted). An occupancy recorded from the matrix
  carries no `registrationId` and is never touched — without that scope, saving
  one household's card would evict everyone a stairwell survey had recorded.
- **The narrow status lift is copied deliberately.** Only `NOT_SURVEYED`,
  `VISITED_NO_ANSWER` and `PARTIAL` are lifted to `COMPLETE`, exactly as
  `recordOccupancy` does. `DEMOLISHED` and `VACANT_CONFIRMED` are findings that
  contradict this one, and a contradiction is for a person to resolve.
- **A منزل attaches to a single-unit structure; a مبنى never guesses.** A house
  card has no units array to tick, so without the inference it could never record
  its occupant. A مبنى is excluded even with one unit — P2-T8 went down that road
  and reverted, and the reason has not changed.

**Building names.** `PropertyEntry.buildingName` and `Building.name` were
unrelated free-text columns with nothing comparing them; two tenants of one block
produced «بناية النور» and «بنايه النور». Now: linked to a *named* building the
card mirrors it read-only; linked to an *unnamed* one the field stays open and
whatever the officer types is promoted onto the building server-side. The lock is
one-directional on purpose — the officer in the stairwell is the person who
learns the name, and locking an empty field would make it unrecordable.

**Prefill.** `registerHref` carried two UUIDs and nothing else, and
`BuildingUnitPicker` returns `null` without a رقم العقار — so the control
*vanished* and the only sign the flat had been chosen was a hidden `buildingId`.
`CitizenEditor` now fetches the building and seeds the first card (parcel, name,
property type via `STRUCTURE_TYPE_MAP`, and the tapped unit's type/floor/side/
area). `occupancyType` is deliberately left blank: whether they own or rent is
what the officer is at the door to find out.

**Add a person from a unit.** Search the register first. Selecting an active file
reveals «صفته في الوحدة». If the unit has no area, the same link can record a
measurement or an unverified reason. If the area is on file, the link displays
that value. Once the search settles, the new-file choices appear below the
results and open the citizen form with the unit selected.
The selected unit's details open by default on the properties step.
Outside the add-person flow, the standalone «مساحة الوحدة» editor records or
corrects the area independently of any person.

### 10.2 P5-T2 — `BuildingLifecycle`

Modelled on the Dutch BAG's *pand* lifecycle, keeping only what a surveyor can
establish by looking: `PERMITTED`, `UNDER_CONSTRUCTION`, `IN_USE`, `DERELICT`,
`DEMOLISHED`, `NOT_REALISED` (BAG's `niet gerealiseerd pand`).

Before it, an officer in front of a half-built shell had two options and both
corrupt the register: invent a `RESIDENTIAL_BUILDING` whose fictional flats then
sit at `NOT_SURVEYED` for ever and hold the coverage percentage down, or record
nothing and leave the parcel looking unvisited.

- `OCCUPIABLE_LIFECYCLE = ['IN_USE', 'DERELICT']` is the census denominator.
  **`DERELICT` is in deliberately** — an abandoned block with a displaced family
  in it is exactly what a war-damage census exists to find.
- The building *count* stays over the whole filtered set; the units the exclusion
  removed are reported as `unitsOutOfScope` and shown on the tile, so a coverage
  percentage that improved because somebody marked a block demolished is
  explainable on the screen showing it.
- `mapPins` returns `surveyRollup: null` for a non-occupiable structure. Its
  units really are `NOT_SURVEYED`, and that is the one colour meaning "send an
  officer"; the map draws it faint through `lifecycleOpacityExpression` instead.
- Default `IN_USE` is not a guess about legacy rows — the UI had no way to
  express anything else, so it is what every existing row means.

### 10.3 P5-T3 — the duplicate guard

§4.4's advisory lock solves the *opposite* problem: it guarantees two officers
surveying one block from the street and the alley receive *different* suffixes,
quietly, with nothing to notice. The census then holds one structure twice and no
constraint can catch it. Q5's clockwise sweep is a convention in a handbook.

`createBuildingSchema.acknowledgedDuplicates` is the moment of noticing. On a
parcel that already carries a structure which may be the same one the server
refuses without it, and answers the refusal with the candidates — code, name, posted number, unit count
and **distance from the proposed pin** — so the dialog can show them without a
second request, which matters most on the offline phone least able to make one.

- **Which structures may be the same one** (decided 2026-12-12): those within
  5 m of the proposed pin, in whole metres, and those the distance cannot be
  measured to. One rule, `mayBeSameBuilding` in the shared
  `building-proximity.ts`, read by this guard, «تصحيح رقم العقار», the editor's
  prompt and «ملاحظات الجودة». Before it, any structure on the parcel was asked
  about. The cost: two records of one building entered more than 5 m apart are
  not asked about, and the pairs found on parcel 56 stood 3.6 to 5.9 m apart.
- `distanceMetres` is **null**, never 0, when either side has no pin. "We cannot
  tell" and "they are in the same place" are opposite findings, and the second
  would talk an officer out of recording a building that really exists.
- **Deduplication is checked before the prompt.** A phone re-delivering a
  creation it already made must not be told the parcel is occupied by the very
  building it made. Pinned by a test.
- `ConflictError` gained an optional `details`, and the exception filter now
  serialises it for both error types. `ApiRequestError.fieldErrors` guards with
  `Array.isArray` — it used to call `.map` unconditionally and would have turned
  a conflict into a `TypeError` inside the catch block meant to display it.

### 10.4 P5-T4 — one dot per building

Two independent causes, and the obvious one was not the main one:

1. **The editor auto-filled every building on a parcel with the same centroid**,
   so they shared byte-identical coordinates. `BUILDING_ZOOM = 16.5` was tuned
   for entrances that *nearly* overlap and cannot separate points that are equal.
   P5-T5 went further and removed the default
   altogether — see §10.6, which is the change that actually moved the dots an
   officer looks at.
2. **Citizen markers came from `PropertyEntry.latitude`, which is the parcel
   centroid** (copied from the cadastre lookup in `RegistrationService.submit`).
   Three cards on one parcel drew as one dot regardless of buildings.
   `computeSpatialData` now prefers the linked building's entrance, resolved at
   read time rather than written back — the pin belongs to the building, and
   copying it would leave two rows to disagree on the first correction.

`buildingCode` had been on the citizen profile since P4-T4 and the citizen page
rendered `buildingName` instead — a free-text string that looks identical whether
the card is linked or not. It now shows «سجل المباني» with the code, which is the
only on-screen confirmation the link exists.

### 10.5 Deferred: subdivision and deed modelling — read this first

**Not done, and not because it is unimportant.** Under Lebanon's joint-ownership
regime a **مفرز** building's apartments each receive a **رقم القسم** appended to
the parcel number, each gets its own **صحيفة عينية إضافية**, and **each قسم is
itself 2400 shares**. «العقار ٤١١٥ القسم ٥» is what appears on the deed, the
إفادة عقارية, the sale contract and any court paper.

`Unit` carries `unitCode` (ours, derived) and `postedNumber` (what is on the
door) and nothing for القسم. D14 says the collector trusts the door over the
register — but there is a third number and it **outranks both legally**. A
collector disputing a fee will be handed a deed with a قسم on it and have nothing
to match it against.

Two things fall straight out, and neither is a small change:

- **`Building.isSubdivided` (مفرز / غير مفرز) is load-bearing.** A غير مفرز
  building is *one* عقار with one share pool over the whole thing; a مفرز one is
  N legal objects with N share pools. Ownership, billing and every conflict check
  change on that flag.
- **The two halves already disagree about shares.** `PROPERTY_FIELD_MAP`
  restricts `shares` to `LAND`; `upsertOccupancySchema` accepts shares on any
  OWNER unit occupancy. The census side is right and the card side is wrong —
  co-heirs holding fractions of a مفرز apartment cannot be recorded from the
  registration form today.

**When it is picked up:** add `Unit.legalPartNumber` (nullable — most village
buildings are genuinely غير مفرز), `Building.isSubdivided`, and lift the `shares`
restriction for `BUILDING`/`HOUSE` cards on subdivided structures. Print القسم
beside `code` and `postedNumber` on notices. Then the ownership-arithmetic report
below becomes possible.

### 10.6 P5-T5, and P5-T7 reverting it — the registration layer stays per-parcel

**What P5-T5 did.** `/map` renders `getRegisteredParcels` — one marker per
رقم العقار, positioned at the parcel's centroid. Reading the user's report of "one
centred dot" as the same defect P5-T4 had just fixed elsewhere, this split the
grouping key to `(parcelNumber, buildingId)` so each censused structure got its
own marker on its own entrance pin.

**Why it was wrong, and reverted.** The map already has a **census layer**:
`getBuildingMapPins` draws an icon per building at its own entrance, coloured by
survey rollup and ringed by damage, above zoom 16.5. Splitting the registration
markers put a second, differently-shaped dot on top of every one of those pins —
two layers saying the same thing in two visual languages, which is worse than
either alone. The user's screenshot showed it plainly: blue dots sitting on green
building pins.

The two layers answer different questions and the split conflated them:

| Layer | Question | Grouping |
|---|---|---|
| `getBuildingMapPins` (census) | *What is standing here, and how far has the survey got?* | One pin per building, at its entrance |
| `getRegisteredParcels` (registrations) | *Who is registered on this عقار?* | **One dot per parcel, at the parcel's point** |

So the grouping key is `propertyNumber` again, `markerKey`/`buildingId`/
`buildingCode`/`buildingName` are gone from `RegisteredParcel`, and everyone on a
plot — linked or not, in whichever block — is under one dot. `computeSpatialData`
was reverted for the same reason; it had no frontend consumer, and leaving it
per-building would have handed a future one the behaviour just rejected.

**What was kept.** The editor still refuses to hand the second structure on a
parcel the same centroid it gave the first (§10.4). That is not about this layer
at all: it is about the *census* pins, which are per-building by design and need
real entrances to be distinguishable from each other.

**The lesson worth keeping.** "One dot where there should be several" had two
possible readings, and the expensive one was assumed. The cheap check — *is there
already a layer that does this?* — was not made. Two overlapping layers is a
design question, not a bug, and it needed asking before the grouping key moved.

### 10.7 P5-T6 — three faults behind one terminal log

A dev-server log after P5-T5 carried three unrelated problems. Two were real
defects with production consequences; the third was self-inflicted and is now
impossible to inflict again.

#### 1. `relation "damage_assessments" does not exist` — raw SQL and the pooler

**Evidence.** Staging Postgres logged the error once, at `2026-09-10 08:18:23Z`,
with **no other Postgres activity in the four-minute window around it**. The
table exists and has since migration 0030. Every Prisma *model* query in the
same request succeeded. Only the raw query failed.

**Cause.** Prisma qualifies its own generated SQL — `?schema=` makes it emit
`"tenant_x"."buildings"`. It does **not** touch `$queryRaw`, so
`FROM damage_assessments` resolves through the connection's `search_path`. That
is session state, and this app does not own the session: `DATABASE_URL` is the
Supabase **transaction pooler** (port 6543, `pgbouncer=true`), where statements
go to whichever server connection is free and session settings are explicitly
not guaranteed to travel with them.

A probe confirmed the mechanism is *usually* fine — 25/25 raw queries resolved
correctly through the pooled URL — which is precisely what makes it dangerous.
It fails rarely, unreproducibly, under load, and takes a whole page with it.

**Fix.** Every raw query in the backend now writes its schema into its SQL:
`FROM ${S}"damage_assessments"`. Nothing sets `search_path`, waits for a
transaction, or costs a round trip — the statement means the same thing on any
connection it lands on. `tenant-schema-ref.ts` holds the helper and the reasoning.

Two things worth knowing beyond the mechanical change:

- **The advisory locks were affected too.** §4.4's suffix allocation keyed on
  `hashtext(current_schema() || parcel)`, and `current_schema()` reads the same
  session state. On a drifted connection it returns `public`, so either every
  municipality's parcel 28 serialises against every other's, or — worse — two
  officers on one parcel take *different* lock keys and the race the lock exists
  to prevent is back. The key is now the schema name as a literal.
- **A missing schema now fails loudly.** `tenantSchemaRef` throws on an invalid
  name. The first attempt put a `schemaRef` getter on `TenantContextService`;
  the integration specs stub that service as a bare object, so the getter came
  back `undefined`, interpolated as a *bound parameter*, and produced
  `syntax error at or near "$1"` — a quiet wrong answer in place of a loud one.
  Call sites now call the helper with `tenantContext.schemaName`, a plain string
  a stub can supply, and an absent one raises a message that names the problem.

**And a guard, because the two versions look identical.**
`raw-sql-is-schema-qualified.spec.ts` reads the table list from
`schema.prisma`'s own `@@map` names — so a table added tomorrow is covered
without touching it — and fails on any `FROM`/`JOIN` naming one of them without
an interpolation in front. CTEs, `generate_series` and subqueries are untouched.
It was verified by breaking a query on purpose and watching it fail.

#### 2. The map cache never heard about the census

`ReportingService` invalidates `dashboard:{slug}:` on registration, cadastre,
citizen and money events. It did not listen to `building.changed`.

That was survivable while markers sat on the parcel centroid. It stopped being
survivable in P5-T5, which positions them on `Building.latitude/longitude`: an
officer places a building's entrance, reloads the map, and **the dot does not
move** — for the whole TTL, five minutes in the shipped config, which reads
exactly like the pin having failed to save.

Now listens to `building.changed` (every write in `BuildingsService` and
`CensusSyncService` — created, edited, deleted, units generated, occupancy
recorded or ended, visit logged, code recomputed) and to `damage.recorded`,
which draws the ring on every census pin and the «مبانٍ متضررة» tile.

#### 3. `Cannot find module './vendor-chunks/zod@3.25.76.js'` — self-inflicted

`next build` and `next dev` share `apps/frontend/.next`. A verification build run
while the dev server is up rewrites the chunks that server is mid-way through
serving, and the dev server then fails at *runtime* on files that no longer
exist — a 500 on every request to a page whose source is fine, plus hot-update
404s and "Fast Refresh had to perform a full reload". Nothing in the error points
at the cause, and it survives until the dev server is killed.

This is the frontend twin of the `nest build` EBUSY hazard §6 already records.

`pnpm build:check` now sets `NEXT_DIST_DIR=.next-check`, which `next.config.mjs`
reads as `distDir`; `pnpm build` is unchanged and still writes `.next`, which is
what Vercel and `next start` expect. `.next-check/` is gitignored **and added to
the ESLint ignores** — without the second, `pnpm lint` reported 3,652 errors from
webpack's own output.

> The `Municipality '_next' was not found` warnings in the same log appeared
> only alongside the stale-chunk 500s and the full reloads, and stopped when the
> dev server was restarted. The service worker is inert on localhost and the
> middleware already rewrites a `_next` first segment to the app's 404, so no
> separate cause was identified and none is claimed. If it recurs on a clean
> `.next`, it is a real bug and this note is the place to start.

### 10.8 What is still not covered

- **No ownership-arithmetic report.** Units with more than one current OWNER
  occupancy whose shares do not sum to 2400 are a detectable conflict and nothing
  detects them. Cheap to add, and the only automated ownership-dispute detector
  the system could have — but it is only meaningful once §10.5 lands, because
  before إفراز the 2400 is over the whole building rather than the flat. Billing
  does read أسهم now (`0075`, 2026-10-07): a flat billed «حسب الأسهم» divides by
  the sum of its owners' أسهم, not by 2400, for exactly that reason
  (`ownerShareOf`).
- **Still no test runner in `apps/frontend`.** The Phase 5 frontend work ships
  verified by `tsc`, `eslint` and a production build only.
- **The offline round trip is still unexercised end to end** (P3-T8's note).
  Phase 5 added `acknowledgedDuplicates: true` to the queued payload — a queued
  creation was answered by a person before it was queued, and without the flag
  the server would refuse it on delivery with nobody at the screen. That
  reasoning is sound and untested against a real airplane-mode round trip.
- **`code` churn on zone reassignment is unaddressed.** `Building.code` is
  recomputed when a parcel moves between sectors; `codeSuffix` and the UUID are
  durable. P4-T4 prints `code` on receipts, so a citizen holding a notice reading
  `A-4115-B` after a sector change is looking for a building that no longer
  answers to that name. D9 states the principle; the printed artefact does not
  yet respect it.
- **Migration 0033 uses a plain `CREATE INDEX`**, which the deploy script flags
  as a write lock. Correct here — `buildings` holds 0 rows in production and a
  handful in staging — but a municipality with a populated census would want
  `CONCURRENTLY`, which cannot run inside the migrator's transaction.

---

## 11. Phase 6 — register-first creation, and a review of Phases 1–5 (2026-09-10)

Two halves. The review found more than the feature did, and several of its
findings were in behaviour Phases 1–5 had marked ✅.

### 11.1 What the review found, and what was done about it

| # | Defect | Fix |
|---|---|---|
| 1 | **`nextval('payment_receipt_seq')` was unqualified** in `payment-ledger.service.ts`, while `FROM ${S}citizen_payments` two methods above had been hardened. The sequence is created per tenant schema (0017), so on a drifted pooled connection a settlement either raises 42P01 *inside* the transaction — after the invoice's `FOR UPDATE` — or silently draws from **another municipality's** sequence. These numbers are printed on receipts handed to residents. | Schema-qualified inside the string literal: `nextval('${this.S}payment_receipt_seq')`. |
| 2 | **«حفظ سريع» had never worked.** `CitizenEditor.submit` rebuilt the payload by hand and omitted `blanketFlagReason` — on the online path *and* the queued one, which share the object. P2-T7's `autoFlags` therefore never fired, and P3-T6's ✅ for it was not true of the shipped code. | The editor calls `toSubmission`. One builder for the payload the form validates and the payload the server receives is the only arrangement where that class of bug cannot recur. |
| 3 | **A re-delivered offline registration was reported as a census failure.** `create` skips the sync when `deduplicated` and expresses "skipped" as the same `null` that means "threw", so the ordinary replay told the officer the link had failed and sent them to the ledger. Doing as they were told creates an occupancy with `registrationId: null` that `endUnclaimed` can never close — the household stays recorded in a flat their file no longer claims, and keeps being billed for it. | `announceCensus` takes `deduplicated` and stays silent; the wire contract now documents both meanings of `null`. |
| 4 | **The offline drain lost the unit matrix.** `if (item.blueprint && !response.deduplicated)`: a create that committed with its response lost meant the retry was deduplicated, the blueprint skipped, and the queue record deleted — a building with zero units, permanently, and nothing anywhere to say twelve flats were expected. | The blueprint is sent on every delivery. `generateUnits` is idempotent per floor, as the guard's own comment conceded — it bought nothing and cost the matrix. |
| 5 | **The reconciliation notice was lost on a re-delivered creation.** The dedup early-return hardcoded `reconciled: false` and never compared `provisionalSuffix` — the one case §4.4's whole apparatus exists for. | The comparison is made against the row that already exists. |
| 6 | **`remove`'s refusal prescribed an impossible action.** The count had no `toDate: null` filter, so it counted ended spells under a message saying «أنهِ الإشغالات أولاً». Ending sets `toDate` (D2), so the count never moved: the officer followed the instruction, retried, and got the identical error for ever. | Two refusals. A current occupancy keeps the actionable message; a building holding only *history* is still refused — the cascade would erase the record of who lived there — but with a message that says so. |
| 7 | **A partial census-sync failure skipped `endUnclaimed`**, so a flat the officer unticked stayed open and stayed billed. | The loop keeps the first failure, runs the release, then rethrows. A unit that failed to apply is still in `keep`, so a transient error never releases an occupancy as though it had been unticked. |
| 8 | **`endUnclaimed` emitted no event and wrote no audit row** — no trail for an eviction that changes what a citizen is billed, and a map cache stale for the full TTL. The reporting handler's docblock claimed it covered "occupancy recorded **or ended**". | Reads the rows before ending them and emits `OCCUPANCY_ENDED` per unit. |
| 9 | **`addUnit`'s advisory lock still keyed off `current_schema()`** — the exact pattern §10.7 removed everywhere else, and the only one left in executable code. | `tenantContext.schemaName` as a literal, as in `create`. |
| 10 | **The raw-SQL guard was far narrower than its docblock claimed** — only `FROM`/`JOIN` plus an `@@map` name, case-sensitively. Blind to `nextval(`, `current_schema()`, `INSERT INTO`, `UPDATE … SET` and lowercase keywords, **which is why 1 and 9 shipped.** | Extended, plus a comment-stripper: the old line-prefix heuristic could not see this codebase's block-comment style, so the prose describing a query tripped the check describing it. **Verified by reintroducing both defects and watching it fail, naming both files.** |
| 11 | **`currentDamageLevels` embedded `Prisma.join(ids)` twice**, once per arm of the UNION, and Prisma flattens an embedded `Sql` at each occurrence — so the statement carried `2 × N` bind parameters. Past ~32,768 candidates that exceeds Postgres' 65,535 ceiling and the ledger stops loading; long before that it is a multi-megabyte statement re-parsed on every keystroke of the search box. | `= ANY(${ids}::uuid[])` — one array parameter, reused in both arms. The cast stays on the parameter so the index on `buildingId` is still usable. |
| 12 | **Billing double-count.** The same occupancy list was handed to *every* card linked to a building, and `heldThroughOccupancy` fires for any مبنى card with no unit rows — so a citizen with two such cards on one block and two flats recorded there was assessed for **four**. `CensusSyncService` dedupes the mirror of this on the write side; the read side had no equivalent. | `attachOccupancies` — extracted, exported and unit-tested. One card consumes the list; a card that itemises its own flats never does (spending it there would under-bill the card that needs it); a منزل card on the same building suppresses it entirely. |
| 13 | **A re-tick logged a phantom visit.** The gate was `!current`, which is right for a straight replay — but `endUnclaimed` sets `toDate`, so the *next* claim looks new. Untick a flat by mistake, save, re-tick, save, and the cell reads «٢ محاولة» for a door somebody stood at once. | Scoped to the registration: re-saving one file never logs twice, while a genuinely new registration on the same flat still does. |
| 14 | **The picker could not tell "no buildings" from "cannot reach the census"** — a failed lookup was caught into an empty list and printed as «لا توجد منشأة مسجَّلة». Offline, where this form mostly lives, it could never say anything else. | A three-state `lookup`. Harmless while the control only offered a link; decisive once it can create one. |
| 15 | Smaller: `unitId` was taken at face value, so a card linked to building A could carry B's unit ids and move B's counters, statuses and cases; `create`'s dedup ignored the parcel; the survey-status filter still returned the demolished buildings the tiles called out of scope; `changePropertyType` silently dropped `buildingId`; `OCCUPANCY_ROLE_BY_TYPE` was `Record<string, string>` — the opposite of the compile-time hole its docblock promised. | All fixed. |

**Left alone, deliberately.** `geometryCenter` is dead code whose comment points
at a caller P5-T5 removed, and the picker's parcel lookup is still undebounced.
Neither is a defect in behaviour. The first is worth a decision rather than a
reflex: delete it, or keep it as the documented reason not to reintroduce a
centroid default.

### 11.2 Register-first creation

An officer standing at a door had to leave the form, open «سجل المباني», create
the building, come back, and re-pick it. Now the form can create it.

**Three decisions, each put to the user and answered:**

- **No pin — D19 stands.** The parcel centroid is *already* stored, on
  `PropertyEntry.latitude`, and `getRegisteredParcels` already draws every
  household on it per رقم العقار. Copying it onto `Building.latitude` would be a
  second copy of a value the system already holds, in a column documented as
  "the entrance, not the centroid" — and §10.4 rejected exactly that write-back.
  «Until the user edits the pin» is also not a state this schema can hold: there
  is no provenance column, so a guess and a surveyed entrance are the same two
  floats, and nothing could list the buildings awaiting a real one. The map
  gains nothing either — `mapPins` filters `latitude: { not: null }`, so a
  pinless building simply has no census pin while its residents still appear on
  the parcel dot.
- **An explicit tap — D24, and D18 restated.** Auto-creating because the picker
  went untouched would mean passing `acknowledgedDuplicates` on a path where
  nobody acknowledged anything. Five households registered on one parcel would
  produce A–F on a plot with one block, every row individually valid and no
  constraint firing — **and by finding 6, none of them could ever be deleted.**
- **Units in the same request.** `CensusSyncService` claims a flat only where
  the card line carries a `unitId`, with one exception: a منزل linked to a
  building holding exactly one unit. A bare shell therefore links the card and
  records no occupancy at all — §10.1's silent under-billing, arriving through
  the feature meant to complete it.

**The three lookup outcomes — which is what finding 14 was for:**

| Lookup result | «منشأة جديدة» | `acknowledgedDuplicates` |
|---|---|---|
| Parcel confirmed empty | **preselected** — corrected in Phase 7, §12 | not sent |
| Parcel has structures | offered **below the candidates** | `true` |
| **Failed / offline** | offered, and says the census could not be checked | `true` |

The third row matters most: offline the listing is *always* empty, so treating
empty as "safe to create without asking" would mint a structure on every field
registration.

**Why the creation is client-side, before the registration.** Not inside
`CensusSyncService`: that method is contractually forbidden from throwing, so a
building the officer explicitly asked for would vanish on failure and leave the
card unlinked; and `importMany` funnels every imported citizen through `create`,
so a 500-row CSV import would mint 500 structures unattended. Client-first also
needs **no change to `CensusSyncService` at all** — by submit time the card is
byte-for-byte the shape produced when an officer picks from the matrix, already
covered by its 20 integration tests — and it inherits the offline path unchanged,
because `clientSubmissionId` is the row's primary key and buildings already
drain before registrations (P3-T8).

**What changed.** `createBuildingSchema` gained an optional `units` array,
reusing `upsertUnitSchema` (whose `sequence` is already server-allocated) plus an
optional client-minted `id` per unit; `create` writes them inside the same
transaction as the suffix allocation, so a half-built structure is not a
reachable state; the picker gained the three-state lookup and the new-structure
branch; `PropertyDraft.pendingBuilding` carries the intent and is stripped by
`toPayloadProperty`; `CitizenEditor.materialiseBuildings` issues the creations
before the registration and queues them offline; and the ledger gained a
`hasEntrance` filter, a «بلا مدخل مُثبت» tile and a matching CSV filter, so the
missing pins are a dispatch list rather than invisible debt.

### 11.3 What is still not covered

- **The DB-backed suites were not run for this phase.** The first attempt failed
  with `Connection terminated unexpectedly` at fixture setup — the connectivity
  mode §6 says to re-run rather than diagnose — and the re-run was blocked by
  the sandbox. Everything here is verified by `pnpm typecheck`, `pnpm lint`
  (0 errors; the same 6 pre-existing warnings), **571 unit tests across 26
  suites**, and `pnpm build:check`. **Run `buildings.integration`,
  `census-sync.integration` and `billing-census.integration` before this is
  trusted in the field** — the inline-units transaction, the `= ANY(::uuid[])`
  binding, the two-refusal `remove` and `endUnclaimed`'s new read are all claims
  about a database. Run them one at a time (see the note at the top of §10).
- **Still no test runner in `apps/frontend`** (§10.8). The picker's three states,
  `materialiseBuildings` and the ledger tile ship verified by `tsc`, `eslint` and
  a production build only.
- **The offline round trip is still unexercised end to end**, and Phase 6 widens
  what it would exercise: a queued building now carries its units, and the
  registration behind it names them before they exist.
- **No merge for duplicate structures.** Finding 6 leaves a building with any
  occupancy history undeletable, which is defensible — but the census still has
  no way to say "these two rows are one block". That is the tool the duplicate
  guard is currently standing in for, and the reason the guard has to be strict.

---

## 12. Phase 7 — the silent link, the empty edit form, and the floor ceiling (2026-09-10)

Prompted by a registration that produced two property cards on parcel 403 and
**no building**, and by the editor's مصفوفة الوحدات section reading as empty when
the building it was editing had units in it.

### 12.1 Why no building was created — and why that was right

`pendingBuilding` is written only by a click handler, and `materialiseBuildings`
is gated on it, so an untouched picker creates nothing. That is the design, and
on this parcel it was the correct answer: **403 already held `C2-403-A`
(«بناية الوفاء», 3 units) and `C2-403-B` («بيت محمد»)**, and two more names were
typed on it. Auto-creating would have produced four structures on a plot that
has two, with `C2-403-C` and `C2-403-D` going onto notices — and by §11.1's
finding 6, none of them could ever have been deleted.

Deriving buildings from the cards instead is the same trap one level down.
`backfill-buildings.ts` groups by `(propertyNumber, buildingName)`, and §10.1
records what that does to real data: «بناية النور» and «بنايه النور» from two
tenants of one block. Name-based derivation mints a building per typo, which is
the problem D1 created the census table to solve.

**What was wrong was the silence, not the refusal.** Five of the fifteen cards in
this municipality are unlinked — every one of them a مبنى or منزل that could
carry a link — and nothing said so: not the form, not the ledger, not the citizen
page.

### 12.2 What changed

| # | Fix |
|---|---|
| 1 | **«منشأة جديدة» is preselected on a parcel the census confirms is empty.** What §11.2's table claimed and the code did not do. Nothing stands there, so D18's guard cannot fire and the tap was a formality that cost a building whenever it went unnoticed. Deliberately **not** on a failed lookup: offline the listing is always empty, and preselecting there would mint a structure on every field registration. |
| 2 | **«بدون ربط بسجل المباني» is an explicit third option.** "No link" and "the officer never saw the control" were the same absence in the draft. It is still a legitimate answer — it just stops being a silent one, and the save-time check below knows not to ask about a card that already answered. |
| 3 | **A save-time confirmation** naming every مبنى/منزل card that will record no occupancy, and every مبنى about to be created with no units. Not a refusal — both are legitimate records — and `destructive={false}` because continuing is the ordinary way through. |
| 4 | **A مبنى created with no unit rows is named in that dialog.** `units.length > 0` gates the inline units while `pendingBuilding` alone reaches `createBuilding`, so a shell could be created that links the card and records no occupancy — §10.1's under-billing arriving through the fix for it. Warned rather than blocked: a card whose unit lines are all «غير مؤكَّد» is honest, and inventing a flat would be a guess. |
| 5 | **The offline queue carries the officer's own `acknowledgedDuplicates`**, not a hardcoded `true`. On a confirmed-empty parcel the question put to them was "create one here", not "this is not one of these" — and there were none to show. Sending `true` pre-satisfied D18 for a delivery landing hours later on a parcel somebody else may have built on. |
| 6 | **No `getBuilding` for a pending id.** It was a guaranteed 404 whose swallowed failure left «لا توجد منشأة مسجَّلة على هذا العقار بعد» rendered directly above the panel announcing one was about to be created. |

### 12.3 The editor's matrix section in edit mode

`withBlueprint` is seeded `!building || building.unitsTotal === 0`, and
**everything except the checkbox was gated on it** — so editing a building with
three flats showed one unchecked box offering to generate a matrix, and nothing
else. No count, no floors, no survey progress, no way through to the drawer.

- **A «المصفوفة الحالية» summary** now states «٣ وحدات · الطوابق الأرضي–٢ · ٣
  ممسوحة» with a button into the matrix drawer, which is where units are
  corrected one at a time. Counts come from the prop and are always available;
  the floor range needs the units, so it degrades to the counts alone when that
  request is in flight or fails.
- **The checkbox relabels to «إضافة الوحدات الناقصة»** when a matrix exists, and
  says what it does — `generateUnits` tops each floor *up to* the requested count
  and never replaces. Calling that "generate" over three existing flats invites
  an officer to expect otherwise.
- **`skipped` is reported.** A top-up over a complete matrix legitimately creates
  nothing, and «تم توليد ٠ وحدة» read as a failure.

Two hazards found alongside it and fixed:

- **Editing an empty shell silently generated six units.** `withBlueprint` seeds
  `true`, the range was hardcoded `0..2 × 2`, and `generateUnits` is gated only
  on `blueprint !== null` — so opening a shell to fix a typo and saving produced
  a six-flat matrix. The range is now seeded from the building's own
  `floorsCount`.
- **`unitType` leaked between openings.** Absent from the reset effect, and its
  only other writer is keyed on `[structureType]` — so editing one building as
  «محل» and opening another of the same structure type generated six shops from
  a form that looked untouched. `resolving` had a narrower version of the same
  fault and is reset with it.

### 12.4 عدد الطوابق is now a ceiling on «إلى الطابق»

There was **no relationship at all**, on either side. A building declared
`floorsCount: 1` accepted `toFloor: 40`, generated forty floors, and had its own
`floorsCount` *raised* to match — the field the officer had just filled in,
overwritten by the field beside it, in the same save.

All six buildings in the first municipality satisfy `floorsCount == max(floor) + 1`
with floors 0-indexed, which is also what `generateUnits` and the inline-units
path already computed. So:

> **`toFloor ≤ floorsCount - 1`.** Basements are negative and are not counted by
> عدد الطوابق, so `fromFloor` stays free to `-10`.

**Which way a disagreement resolves depends on whether the officer stated both
numbers:**

| Path | Rule | Why |
|---|---|---|
| Blueprint form | **Cap** `toFloor`, and clamp it when عدد الطوابق is lowered | Both numbers are stated in one form; a contradiction is an error to show, not a correction to apply |
| `generateUnits` | **Refuse**, naming both numbers | Backstop for a client that skips the UI. The monotonic raise is gone |
| `addUnit` | **Raise** `floorsCount` | An officer on a fourth floor the register calls three-storey is correcting it, with no second number in front of them |
| Inline units on `create` | **Derive** `floorsCount = highest + 1` | The registration card never asks for عدد الطوابق |

Also fixed in the same memo, each a line: the `min`/`max` attributes were HTML
hints a keyboard walked straight past, so a typed `999` reached «٩٩٩ وحدة
ستُنشأ» and the request; and `plannedUnits` was never checked against
`MAX_GENERATED_UNITS`, so a 2,000-unit blueprint saved the building and then
failed on the matrix, rendering as a save error for a building that had in fact
been saved. **`floorsCount` now defaults to 3 on create**, agreeing with the
`toFloor: '2'` default beside it — which is what P3-T2's «3-floor / 6-unit»
acceptance criterion always claimed and the field never did.

### 12.5 What is still not covered

- **No DB-backed suite has been run for Phase 6 or Phase 7.** Verified by
  `pnpm typecheck`, `pnpm lint` (0 errors; the same 6 pre-existing warnings),
  **571 unit tests across 26 suites**, and `pnpm build:check`. The floor rule's
  three new cases live in `buildings.integration.spec.ts` and have **not been
  executed**. Several existing tests in that file were creating one-storey
  buildings and generating flats above them — every one was corrected to declare
  the floors its blueprint describes, which is itself a claim only a run can
  confirm.
- **Still no test runner in `apps/frontend`** (§10.8), so `censusConcerns`, the
  preselect effect and the matrix summary ship verified by `tsc`, `eslint` and a
  production build only.
- **`hasEntrance` and the «بلا مدخل مُثبت» tile from Phase 6 are still unexercised**
  against a database.
- **No merge for duplicate structures.** Still the missing tool the duplicate
  guard stands in for, and the reason it has to be strict.

---

## 13. Phase 8 — the first days in production (2026-09-13)

Field work started on production on 2026-09-12. Within a day it produced six
findings. Five are fixed here. The sixth, repairing citizens merged on that day,
is **deliberately not included**; it is being handled separately.

### 13.1 Registration merged different people on a document number

`RegistrationRepository.submit` upserted citizens on (نوع الوثيقة, رقم الوثيقة),
and the update branch wrote the new filing's name and household over the
existing row. Officers had been told the document was optional, so they typed
shared or invented numbers. On parcel 6, several brothers became one citizen
carrying the last brother's name.

- **No overwrites on create.** A number is looked up first. If nobody holds it
  (`NEW`), a new citizen gets the number. If a citizen with the same folded name
  holds it (`ATTACHED`), the registration joins that file and nothing on it
  changes. If the holder's name differs (`CONFLICT`), a separate citizen is
  created without the number, and the number goes into a «غير مؤكَّد» flag
  (`registration-identity.spec.ts`).
- **The identity document is no longer collected** for a Lebanese citizen.
  رقم السجل stays required. A non-Lebanese person's passport and residency
  numbers are «إلزامي إن وجد» (`Field.optionalLabel`), and both may be empty.
  An edit never writes identity columns it wasn't sent
  (`citizenColumnsForEdit`), so the real numbers already stored survive.
- **New filings release only what they claimed.**
  `CensusSyncService.syncRegistration` has a `scope`. Create passes
  `REGISTRATION`; edit keeps `CITIZEN`. Before this, the second filing on a
  citizen closed the first filing's flat.

### 13.2 «إنهاء الإشغال»

- **Confirmation first.** `EndOccupancyDialog` asks for a date and a required
  reason (`OccupancyEndReason`, migration 0040). The reason must fit the role:
  an owner can't «move out», and a tenant can't sell. The server refuses a
  mismatch, an already-ended spell, or an end date before the start.
- **Labelled by role, behind a ⋯ menu.** «إنهاء الملكية» / «إنهاء الإيجار» /
  «خروج الشاغل». Spells ended «سُجِّل بالخطأ» are kept in the database and
  hidden from the unit's history.
- **An owner no longer blocks «تأكيد الشغور»,** on the client or the server.
  The old refusal is what taught officers to end ownerships just to record an
  empty flat.
- **`building.changed` finally has an audit subscriber.** The comments had
  always claimed one existed.

### 13.3 The matrix shows the unit's state, not only who is recorded

`cellBadge` now answers two questions. Colour and short label give the state
(green = lived in, blue = vacant, unfinished or seasonal, amber = something that
decides a bill is missing, red = a contradiction). The second line names who is
recorded. `UnitStateLegend` sits under both matrices.

`BuildingDetail.units[].ownerDeclaredStatus` carries the owner card's حالة
wherever the unit has none. That is the same order billing reads them in, so
the tile can't disagree with the bill.

### 13.4 «غير مقيم في البلدة» (stored NON_RESIDENT_OWNER) and «مسكن موسمي»

- **Owner record.** `User.residence` (`CitizenResidence`, NOT NULL DEFAULT
  `RESIDENT`), plus `residencePlace` and a local contact. The record asks for
  names, phone and place of residence only. Its cards may only be OWNER, and it
  is excluded from population figures. The form shows likely duplicates by name
  or phone while typing.
- **Seasonal home.** `UnitStatus.SEASONAL`, plus `presenceMonths`,
  `ownerLastStayAt` and `vacancyDeclaredAt` on the unit. These are recorded, not
  billed from. The owner still bears occupancy fees
  (`OWNER_BILLED_WHILE_ABSENT`; pinned in `assessment.spec.ts`), because a
  building is presumed occupied until a تصريح بالشغور is filed.

The legal basis is Law 60/1988 (Art. 3–4, 7, 11, 14, 17, 78–79), with Shura and
هيئة التشريع opinions. See the `reference-law-60-1988-rental-value` memory.

### 13.5 Fee bearer guidance corrected

Art. 78 puts the *construction* fee for sewers and pavements on the owner.
Art. 79 puts the annual *maintenance* fee on the occupant, and it isn't owed on
a vacant building. `feeBearerHint` and `fee.schema.ts` used to call the whole
fee owner-borne.

### 13.6 Migration 0040 and deployment order

`0040_owner_records_and_occupancy_end` is additive only: a new enum, new
nullable or defaulted columns, and `ADD VALUE 'SEASONAL'`. It has been applied
**nowhere but a throwaway test database**.

> **Deploy order matters.** Prisma selects every column of `users` and `units`,
> so code from this phase running against a schema without 0040 fails every
> citizen and building read. Apply it with `pnpm db:deploy:staging`, then
> production through the workflow, **before** deploying the code.

**Verification:** `pnpm typecheck` clean. ESLint shows 0 errors on the changed
areas. **681 unit tests / 33 suites**, plus **95 integration tests / 5 suites run
serially** against Docker Postgres 16 with every migration through 0040 applied.
`pnpm build:check` passes. Run the integration suites with `--runInBand`: run in
parallel, they share one database and fail each other.

**Not covered:** the frontend still has no test runner, so the new dialog,
matrix labels, owner form and duplicate hint are verified by `tsc`, lint and a
production build only. The UI hasn't been exercised in a browser, because
staging lacks migration 0040.

### 13.7 The non-resident record is widened to tenants, and land tenancies are fixed (2026-09-13)

The trigger was a shop in town rented by someone who lives in another town.
They are the occupant, so the rental-value fee and the annual sewer/pavement
maintenance fee fall on them (Law 60/1988, Art. 4, 12 and 79). The occupancy
notice names the occupant and where they live (Art. 14). Neither record type
could hold this person: a household file demands a household, and the owner
record refused anyone who wasn't an owner.

**The record now means «غير مقيم في البلدة».** The stored value stays
`NON_RESIDENT_OWNER`. Migration 0040 was already applied on staging, and
renaming an enum value is a one-way change, so only the label and the rules
changed. The misnomer is documented on `CITIZEN_RESIDENCE`.

| Card on a non-resident record | Allowed |
|---|---|
| OWNER of anything | Yes. An OWNER of a dwelling (شقة، منزل) may not say «مشغولة من المالك»; the true answers are «مسكن موسمي» or «شاغرة» |
| TENANT / FREE_OCCUPANT of محل، مكتب، عيادة، مستودع, or أرض | Yes |
| TENANT / FREE_OCCUPANT of شقة، منزل، خيمة | No. Someone who rents a home and lives in it is a household. If it's used for something else, its unit type is wrong |

The rule is enforced in three places. They must stay in step:

- **`nonResidentCardIssues`** (the shared submission schema): the form and
  `POST/PUT /citizens`.
- **`assertNonResidentOccupancy`** (`OccupancyWritesService.recordOccupancy`): the
  matrix. Without it the unit panel is a way around the form, and `claimOnFile`
  would create the card the form refuses.
- **`PropertyCard` / `UnitsEditor` / `UnitStatusChoice`**: stop offering the
  refused options. Each keeps showing a value that's already set, so the
  officer can see what's wrong.

Dwellings are `DWELLING_UNIT_TYPE` = شقة and منزل مستقل.

**Two land defects came to light.**

1. **أسهم were required on every land card.** Shares are ownership, so a farmer
   renting a plot had to invent a number. Now `ownerLandShares` requires them of
   the owner only, and `PropertyEntry.normalise` strips them from anyone else.
2. **A rented plot was billed twice** under an occupant-borne notice that
   reaches أرض. The owner's plot had no status (so it was billed) and the
   tenant's card was billed too. An owner's land card now carries حالة الأرض,
   stored in the existing `property_entries.unitStatus` column, with no
   migration. «مؤجرة» or «مشغولة بتسامح» exempts the owner, exactly as it does
   for a منزل. The form doesn't offer «مسكن موسمي» or «قيد الإنجاز» for land.

**`withResidence` no longer turns every card into «مالك».**

**Verified:** 702 unit tests (34 suites) and 96 integration tests (5 suites,
`--runInBand`, Postgres 16 with migrations through 0040). New tests:
`owner-record.spec.ts` (non-resident and land cases),
`non-resident-occupancy.spec.ts`, the entity's land tests,
`assessment.spec.ts` «a rented plot is billed once», and an integration test
recording a non-resident as a shop tenant and refusing them as a flat tenant.
Typecheck, lint (0 errors) and `pnpm build:check` are clean.

**Known gaps:**

- **Companies.** A bank branch or a chain pharmacy is recorded as a person, so
  record the person responsible.
- **Summer tenants of a flat** (a Beirut family renting for July–August) are
  refused as non-residents. Revisit if it comes up.
- **Month-by-month billing** for a seasonally closed shop (Art. 11) is not modelled.

## 14. Habitability, re-inspection and the fee hold (2026-10-06)

`PR #88` added a sixth damage level, `UNINHABITABLE`, with a re-inspection day
that only it could carry. The review found it broke D4 — donors and the national
datasets read the five UN-Habitat levels, and a sixth is a value nobody else's
data has — and that nothing surfaced the day once recorded. The product owner
decided (2026-10-05): keep the scale verbatim, ask habitability separately,
prefill it where the level decides it, and stop charging the occupant of a home
nobody can live in until a re-inspection says otherwise.

**The reading.** `damage_assessments.habitable` (`0071`) is the second answer.
`habitabilityFor(level)` (`damage-rule.ts`) is the prefill and the rule:
collapse and evacuation are «غير صالحة», locked; none and minor damage start at
«صالحة»; restricted use must be answered; unclassified asks nothing. `0071`
rewrote the rows recorded at the retired level to `RESTRICTED_USE` with
`habitable = false`, and three CHECKs keep the column honest
([docs/database.md](database.md)). `reinspectAt` is accepted only on a reading
with `habitable = false`, and only for a day not yet gone on the municipality's
calendar (`isReinspectDayAhead`).

**Which reading applies.** A unit's current reading is the latest of its own
and its building's (`currentReadingForUnit`), so a building-level «غير صالحة»
covers every flat in it and a later building-level reading that answers clears
it. A reading from before the question, at collapse or evacuation, counts as
uninhabitable (`isUninhabitableReading`); one at restricted use assumes nothing.
A «غير مصنّف» reading with no answer judged nothing, so it decides nothing about
habitability: the hold, both worklists and the notice read the latest reading
that answers (`answersHabitability`, its SQL twin `answersHabitabilitySql`, and
`currentReadingForUnit(…, { answering: true })`), and a satellite pass recorded
as unclassified never ends a hold a field visit started. The history keeps it.

**The worklist.** «بانتظار إعادة الكشف» (`GET buildings/reinspections`) lists the
units and buildings whose current reading says nobody can live there, overdue
first, scoped like the other two worklists (`worklistOwnerFilter`). The matrix
drawer and page show the reading's re-inspection notice; both read the same
component (`components/admin/damage/`).

**The fee hold.** `assessCitizen` (`fees.service.ts`) charges no fee on such a unit
(Law 60/1988 Art. 11 and 79 tie the rental-value and maintenance fees to actual
occupancy). Since 2026-10-07 owner-borne fees are not charged on it either — the
user decided «not habitable → exempt». The count travels on the bill
(`uninhabitableUnitCount`, «وحدة غير صالحة للسكن معفاة»),
in the issue summary (`uninhabitableUnits`) and in the recurring run's log, apart
from the review hold. The hold is recomputed on every (daily) run, so once a
re-inspection reads the unit habitable the next run charges it. **Since BF-84
(decided 2026-12-07) it is charged the months left of the period in progress**,
counted from the visit that read it habitable, the month of the visit counted whole
(art. 11): a flat exempt on 1 January and read habitable in September owes four
twelfths of the annual fee, by a supplementary charge, not the whole year and not
nothing until next year (`habitableAgainSince`, `supplementaryCauses`;
docs/billing-charges-plan.md §3.5). A one-off fee (`ONCE`) has no next
period, and the recurring run skips it, so its issue toast says to charge such a
unit with an individual fee once a re-inspection reads it habitable
(`fees.issue.uninhabitableOnce`).

**The record.** Every reading writes `DAMAGE_RECORDED` to the activity log,
filed under the building (`AuditService.onDamageRecorded`), with the unit's id
and code (null for the whole building). It did not before: `damage.recorded` was
heard only by the dashboard cache. «فواتير تأثّرت بتصحيحات» lists a reading beside
an open bill of a holder of that flat, or of any flat when it read the whole
building (`bill-corrections.ts`), as a real change on the day it was recorded —
which never on its own makes a bill one a correction affected, since the hold
runs forward.

**Seeds.** `pnpm db:seed:census` records habitability on its readings and puts a
re-inspection day, always ahead, on some of the uninhabitable ones. It adds to an
existing local database without rewriting it, so readings seeded before `0071`
keep `habitable` NULL until the database is reset.

**Verified:** `damage-habitability.spec.ts`, `damage-audit.spec.ts`,
`assessment.spec.ts` (the hold), `bill-corrections.spec.ts` (the reading on an
affected bill), `worklist-query.spec.ts` (the worklists' query),
`buildings.integration.spec.ts` (the worklist, the building-level reading, a
reading that judged nothing, the CHECKs on Postgres 17) and the frontend's
`damage-reading.test.ts`.

**Still open:** whether «المحاسب» should see «بانتظار إعادة الكشف» — the role that
issues fees cannot open the list of units the hold applies to
([docs/open-decisions.md](open-decisions.md)).

## 15. One home on several levels, and a house that grows (D28, 2026-10-17)

**Why.** The municipality charges per roof («لكل سقف»): one level is one roof,
a **duplex flat 1.8**, two separate flats stacked on each other **2**. D27 left a
duplex as two flats or one flat with a note, which billing cannot tell apart.
Separately, a «منزل» card claims the one unit of a one-unit structure by
inference (five readers count units to find it), so when an officer added a
second unit the next save of the file closed the household's occupancy and
recording them on the new unit opened a second card. That happened five times in
production (B-1-352-A, Z-5-201-A, A9-1225-A, A6-974-B, Z-3-52-A), all repaired by
hand on 2026-10-14.

**The model (0095).** `units.levels` — how many levels one unit spans upward
from `floor`, its entrance and the floor its code is read from. Dwellings only
(`units_levels_dwelling_only`), 1–6 (`units_levels_range`). The rules live in
`packages/shared-schemas/src/unit-levels.ts`; the layout in `unit-layout.ts`
(`layoutBuildingFloors`): floors are laid out from the lowest up, and each floor a
home rises into receives a *continuation* block in its entrance columns before
that floor's own units are placed. Every overlap check — the paint grid,
`resizeUnitSpan`, `addUnit` with columns, a level change — reads that layout.

**Billing.** Only `PER_UNIT` notices weigh levels (`roofWeight`): a flat by
`system_settings.levelFactors` (`{"2": 1.8}` by default; a count with no factor
makes the citizen *unassessable*, never billed as 1 or N), a house one full roof
per storey (the user's answer: the discount is for flats). `PER_AREA` charges
the area of every level; `FLAT` is per person. The bill line carries `levels`
and `levelFactor`, and `chargedUnits` is the weighed sum. Officer pay is
unchanged: a duplex is one unit, $1.

**A house that grows.** Adding a unit to a structure whose one unit is held on a
«منزل» card — or to a bare «منزل مستقل» — is refused with
`HOUSE_GROWTH_UNANSWERED` until the officer answers:

- **«طابق إضافي من المسكن نفسه»** (`EXTRA_LEVEL`, only directly above the home):
  no unit is created; the unit rises a level and the floor count follows.
- **«وحدة مستقلة»** (`SEPARATE_UNIT`): the unit is created and, in the same
  transaction, every «منزل» card on the structure becomes a «مبنى» card whose
  one row names the house's unit (`house-growth.ts`, `promoteHouseCards`). The
  card keeps its id, link, documents and filing officer; its area, side, shared
  rights and owner's status move onto the row, and so do their «غير مؤكَّد»
  flags (`withHouseFieldsOnRow`). A «منزل مستقل» still takes no second unit —
  `assertUnitFits` asks for «بناية سكنية» first.

The matrix, the drawer and the building editor's rehearsed save all ask it.

**Safety nets.** A filing or an edit that *creates* a «منزل» card on a structure
with several units is refused (`HOUSE_CARD_ON_MULTI_UNIT_BUILDING`,
`infrastructure/prisma/house-card-guard.ts`). The census sync holds such a
card's spells as unresolved instead of closing them. The quality screen lists
any that remain (`HOUSE_CARD_ON_MULTI_UNIT_BUILDING`, HIGH, not dismissable).

**Drawing.** The matrix draws an upper level as a joined «↑ 0001 · دوبلكس» tile
that opens the same unit; the paint grid draws it as the same block and refuses
to paint over it; the building drawing lights both floors. «عدد طوابق المسكن» is
set from a panel under the selected dwelling (`unit-levels.tsx`), and the
per-roof factors from Settings › المالية. The empty-top warning counts a home's
levels — so a two-storey house whose unit still says one level is now flagged.

**Setting it on a save (FX-10, D-6, 2026-12-10).** `levels` is an optional field of a matrix save's `add` and `update` cells
(`matrixCell`) and of the units a building is created with. Absent means one level on an added or created unit and
"unchanged" on an updated one, so a body queued offline before this still replays. Every path applies the rules of
`PATCH units/:id`: a dwelling only (`UNIT_LEVELS_NOT_DWELLING`, naming the unit, said before the insert), the floors above
free (`UNIT_LEVELS_BLOCKED`, `UNIT_ON_UPPER_LEVEL`, one function: `unit-levels-free.ts`, also run over a created building's own
units), and `floorsCount` raised to hold the home's top level. A refusal writes nothing, and `dryRun` reports it.
Tested in `matrix-save.integration.spec.ts` and `packages/shared-schemas/src/unit-levels-input.test.ts`.

**In the building editor (FX-17, 2026-12-10).** The units step's sheet has «عدد طوابق المسكن» as a segment (طابق واحد / دوبلكس /
تريبلكس) for a dwelling only; a home loaded with more than three levels keeps its value as a fourth segment. A home takes the
cells above it and the floor count grows to hold its top level; if another unit is drawn on those cells the sheet refuses it
under the control and sends nothing. On a «منزل مستقل» the floors and columns steppers are hidden and «+ إضافة وحدة أخرى
(محل، مستودع…)» is a 48px button; the house→building question is unchanged. `matrixSave` sends `levels` on every update (the
baseline compares it, so setting a duplex back to one level is a change) and on an add above one; `flattenGridUnits` sends it
on a create only above one, so a queued offline body keeps its shape. Tested in `unit-grid-levels-dom.test.ts` and
`building-editor-dom.test.ts`.

**The unit type as chips (FX-16, 2026-12-10).** The sheet's «نوع الوحدة» is `UnitTypeChips`, not a Select: the first nine premises, in
`unitTypeOptions` order, as a 3-column grid of 48px chips (a chosen type past the ninth takes the ninth place); above nine,
«أنواع أخرى…» swaps the body for a search box and the whole list (filter as you type, «رجوع» changes nothing, focus goes to the box
and back to the button). PILOTIS and EMPTY_FLOOR sit in their own labelled row and always show. A pick still sets `unitType` and
`unitTypeId` through `chosenType`, so the save body is unchanged. Tested in `unit-type-chips-dom.test.ts`.

**Touch on the units step (FX-15, 2026-12-10; D-4, not confirmed by the product owner).** A finger or a pen taps one cell: pointerup
within 8px of its pointerdown opens that cell's sheet, a move past 8px or a `pointercancel` opens nothing, and there is no drag-extend (a
wider unit is set with the sheet's width stepper). A mouse drags across cells exactly as before. The cells are `touch-manipulation`,
not `touch-none`, so a swipe that starts on the grid scrolls the page, and they are 48px (`h-12`). The sheet's stepper and
buttons keep `Button`'s `coarse:h-12` (the `size-8` / `h-9` overrides do not defeat it; the delete icon gains `coarse:min-w-12`). An
empty cell still has no keyboard activation (it has only `onPointerDown`): a known gap, not changed here. Tested in
`unit-grid-touch-dom.test.ts`; the headless-browser touch run was not done (no `playwright-core` in the repo).

**Verified:** `unit-levels.spec.ts`, `unit-levels-billing.spec.ts`,
`record-editing-guards.spec.ts`, `house-growth.integration.spec.ts` (Postgres 17:
the B-1-352-A replay, a tenant's card, the house structure, `EXTRA_LEVEL`, the
dwelling rule, a blocked upper floor, a stray card held), the whole backend suite
on Postgres 17, and the frontend's `floor-count.test.ts` and
`fee-assessment.test.ts`; rendered at 360/1440, light/dark, ar/en.

**Converting what was recorded before (`feat/duplex-merge`).** A SUPER_ADMIN folds
the flat directly above a flat into it — «دمج مع الوحدة العلوية كدوبلكس…» under the
selected flat, shown only when a flat stands there in the same columns. It is
«حذف تصحيحي» of the upper flat (`planUnitCorrection`, unchanged), plus what makes
it a merge: the upper flat's visits and cases move down, the lower flat takes
`levels` and the summed area (or the whole home's, typed), and its file lines
take the area too (`UnitCorrectionService.applyMerge`, `duplex-merge.plan.ts`,
`GET/POST corrections/units/:unitId/merge-upper`). It refuses two flats that are
not one household — someone upstairs not recorded downstairs in the same
capacity, a card naming only the upper flat — and a standing vacancy, a
different exemption or co-owner method, or an unknown area. Preview,
fingerprint, the upper flat's code typed, one transaction, audit
`UNITS_MERGED_AS_DUPLEX` on the building and each file. The upper flat's line
closes «سُجِّل بالخطأ», so its officer loses that unit's dollar.

«ملاحظات الجودة» lists the candidates (`UNIT_LEVELS_TO_CONFIRM`): one
owner-occupier in two stacked flats, a «دوبلكس» note on a one-level unit, and a
house with more storeys than its unit's levels. All dismissable.

**Still open:** existing two-storey houses keep `levels = 1` until an officer
sets it — the municipality approves that list, since each storey raises the
bill. Multi-level shops are out of scope.

## 16. Building types an administrator adds, «أنواع المباني» (2026-11-16)

The user's request of 2026-11-16: the administrator adds the building types the list does not have
(مدرسة, مستوصف, مبنى بلدي, …) and picks them in the building wizard, on the map and in the reports.

### 16.1 A hybrid, not a table in place of the enum

`StructureType` drives behaviour — `STRUCTURE_TYPE_MAP`, `isDwellingUnitType`, the estate and house
rules, what the census counts — and a type typed into a form would have none of it. So each type
**takes the behaviour of one `StructureType`**, and a building keeps `buildings.structureType`, written
by the server from its type (`resolveBuildingType`, `buildings/building-types.ts`) and read everywhere as
before.

| # | Decision (2026-11-16) |
|---|---|
| 4 | A new `StructureType`, `PUBLIC_INSTITUTION` «منشأة عامة / خدماتية», for public and service buildings (0105, alone). Not `PUBLIC_FACILITY`, which `FeeExemptionReason` uses. `STRUCTURE_TYPE_MAP`: `BUILDING`, units start as `OFFICE`; a dispensary's own type starts them as `CLINIC`. On the map: a pediment on columns. |
| 5 | Each municipality keeps its own list: `building_types`, a tenant table (0106). |

### 16.2 The rules

- 0106 inserts one **system** type per `StructureType`, named as `labels.ts` names it, its units as
  `STRUCTURE_TYPE_MAP` starts them. A system type's structure never changes
  (`BUILDING_TYPE_SYSTEM_STRUCTURE`, and the trigger `building_types_system_rewrite` under it); a custom
  type's only while no building has it (`BUILDING_TYPE_STRUCTURE_IN_USE`). Renaming changes the label.
- A type is never deleted, only switched off, as the expense categories are. A switched-off type is
  refused on a new building (`BUILDING_TYPE_INACTIVE`) and kept on the buildings that have it.
- Create and edit: a type sent decides the structure, and the body's `structureType` beside it is not
  read. Only a structure sent (an older client, a queued offline save): the building is filed under
  that structure's system type. Neither, on an edit of a building with no type yet: it is given its
  structure's system type. `buildings.buildingTypeId` is nullable in this release and backfilled; making
  it NOT NULL is a later contract step.
- **A building's type changes no fee.** Units keep their `UnitType`, and fees read it. To exempt a
  public school, exempt its units («قائمة الإعفاء من الرسوم», docs/fees-system-rearchitecture-specification.md §9).

### 16.3 Where it shows

- Routes: `GET building-types` (`BUILDING_TYPE_READ_ROLES`, every staff role; `?includeInactive=true`),
  `POST` and `PATCH :id` (`BUILDING_TYPE_ADMIN_ROLES`, the manager), Tier 1 `BUILDING_TYPE_CREATED` /
  `BUILDING_TYPE_UPDATED` filed as `BuildingType`. No delete route.
- `buildings/types` «أنواع المباني» (linked from «سجل المباني»): the list, and the manager's add, edit,
  switch off and on.
- The wizard and the editor pick a type (system types first, then the municipality's; a type
  switched off shows only on the building that has it), and the matrix starts a new unit above ground
  as the type's `defaultUnitType`. Without a list on the device and without a network, the structures
  are offered as before.
- «سجل المباني»: a type filter (`buildingTypeId`, the facet `buildingTypeIds`), the type's name in the
  column and the CSV. The map: a type filter and the types with their counts in the legend
  (`BuildingMapPin.buildingTypeId`). The dashboard: «المباني حسب النوع» (`census.buildingsByType`,
  `NONE` for a building not typed yet).
- Offline: the active list is kept on the device (`lib/offline-db.ts` `referenceData`, `DB_VERSION` 3;
  `useBuildingTypes` in `lib/building-types.ts` answers it when the network is unreachable).
- The in-app backup carries the table (snapshot version 7).

Tests: `infrastructure/prisma/building-types.integration.spec.ts` (0105/0106: the system rows against
the SQL enum, the backfill, the trigger, the keys), `features/buildings/building-types.integration.spec.ts`
(the system types against the shared `STRUCTURE_TYPE`, the structure from the type, an inactive type,
the fixed structures, the audit rows), `lib/building-types.test.ts` (the offline copy, the types
offered), `route-inventory.spec.ts`.

## 17. Unit types an administrator adds, «أنواع الوحدات» (2026-11-21)

The user's request of 2026-11-21: the manager adds the unit types the list does not have (مدرسة, شركة
كهرباء, شركة مياه, …) as he adds building types, and picks them in the building editor and the matrix.
It sat on the same page, `buildings/types`, as a second tab.

### 17.1 The same hybrid, one level down

`UnitType` is a Postgres enum that fees, the area brackets, `isDwellingUnitType`, the structural rule
and the census all read. So each unit type **takes the behaviour of one premises `UnitType`**
(`baseType`), and a unit keeps `units.unitType`, written by the server from its type
(`resolveUnitType`, `buildings/unit-types.ts`) and read everywhere as before.

| # | Decision (2026-11-21) |
|---|---|
| 6 | Hybrid: a custom type follows a base type by default, and may later carry a fee of its own. |
| 7 | The type's own fee is set **on the fee notice** (the notice picks the custom type as a target), not stored on the type. A later phase. |
| 8 | Phase 1 now: types that follow a base, in their own migration PR (0109) first, then the API, the tab and the pickers. |
| 7 (built) | **Built 2026-12-05 (BF-24):** a fee notice picks types by id (`unitTypeIds` in its scope) and bills units of exactly that type; a unit's type is the census unit's, else its card's, else its base's system type. A type's *own fee amount* is still not stored on the type. |
| 7 (built, 2) | **Built 2026-12-09 (D17 of the fee spec):** a bracket table («جدول الفئات») may name a type by id, so a mosque or a restaurant has a price of its own while its base keeps deciding every census rule; a type with no table follows its base's. The unit-type menu of the matrix lists the municipality's types beside the bases. |
| 10 | Every municipality starts with 27 default types (0110): the public, utility, worship, health, shop and workshop types, **one type per name** — a pair such as «مسجد / كنيسة» is two. Each takes the base whose picture and billing fit: `OFFICE` for مدرسة, شركة كهرباء, مؤسسة مياه, سرايا, مبنى بلدي, مخفر, مركز أمني, مسجد, كنيسة, دار عبادة, مصرف; `CLINIC` for مستوصف, مركز صحي; `SHOP` for مطعم, مقهى, صيدلية, مخبز, فرن, محطة وقود, سوبرماركت, ملحمة, صالون حلاقة, صالون تجميل; `WAREHOUSE` for ورشة, مشغل, معمل, مصنع. The «figure» a type shows is its base's elevation picture (`property-illustrations.tsx` draws by `unitType`), so no drawing code changed. They are ordinary rows, not system rows (one system row per base). Public buildings and places of worship are billed as offices until exempted on «قائمة الإعفاء من الرسوم». |
| 11 | «Their figures» (the user, with a screenshot of the building drawing): each default type is drawn **as itself** in the elevation, as **fully separate drawings**, not a symbol on the base's front; **defaults only** — the manager picks no figure. 27 drawings, one per default type (`UNIT_FIGURE`, `unit-figures.tsx`), kept in `unit_types.figureKey` (0111) so a rename keeps it. This corrects the reading of decision 10, where "figures" meant the base's picture. |
| 9 | One flat list on screen (after the first build showed a base column and a system / municipality badge): the form asks for the names only, nothing says what a type bills as, and a new type bills as `DEFAULT_UNIT_TYPE_BASE` (`OFFICE`). The base stays in the data and the API. |

### 17.2 The rules

- 0109 inserts one **system** type per premises `UnitType` (seven), named as `labels.ts` names it.
  `PILOTIS` and `EMPTY_FLOOR` describe a floor, not premises: no type, no base, and a unit of either
  keeps `unitTypeId` NULL. A system type's base never changes (`UNIT_TYPE_SYSTEM_BASE`, and the trigger
  `unit_types_system_rewrite`); a custom type's only while no unit has it (`UNIT_TYPE_BASE_IN_USE`).
- A type is never deleted, only switched off. Refused on a new unit (`UNIT_TYPE_INACTIVE`), kept on the
  units that have it.
- Create and edit: a type sent decides `unitType`, and the body's value beside it is not read. Only a
  `unitType` sent (an older client, a queued offline save): the unit is filed under that base's system
  type — **unless it already has a type with that base**, so a school stays a school when its base is sent
  again. Neither, on an edit of a unit with no type yet: it is given its base's system type.
  `units.unitTypeId` is nullable in this release and backfilled; reading it as always set is a later
  contract step.
- **A custom type bills as its base** — `OFFICE` for one added from the screen. The same fees, brackets
  and exemptions, **until a bracket table names the type by id** (D17 of the fee spec): then that table prices it, and
  only it. A type added later is in the matrix's menu at once, with no deploy. To exempt a unit, use «قائمة الإعفاء من الرسوم». No screen shows or changes a type's
  base, and none offers a fee of its own for a type yet.
- The duplicate-unit question on a floor still matches on the **base** (`floor` and `unitType`), so two
  custom types with one base on a floor are asked about, as two shops are.

### 17.3 Where it shows

- Routes: `GET unit-types` (`UNIT_TYPE_READ_ROLES`, every staff role; `?includeInactive=true`), `POST` and
  `PATCH :id` (`UNIT_TYPE_ADMIN_ROLES`, the manager), Tier 1 `UNIT_TYPE_CREATED` / `UNIT_TYPE_UPDATED` filed
  as `UnitType`. No delete route. `unitTypeId` is audited on `UNIT_UPDATED`.
- `buildings/types?tab=units` «أنواع الوحدات»: one flat list with each type's unit count (no base, no
  system / municipality badge), and the manager's add, rename, switch off and on. The form asks for the
  names and the order; a type added there bills as an office.
- The building editor's paint grid, the matrix view's and the drawer's «إضافة وحدة» offer the types (system
  first, then the municipality's; one switched off shows only on the unit that has it); tiles, the legend's
  tally and headings name a unit by its type. Without a list and without a network, the base types are
  offered as before and the server files each under its system type.
- The in-app backup carries the table (snapshot version 8).
- The building drawing (the matrix page and the unit drawer): a unit whose type has a figure shows it on its front —
  the unit must be filed under the type, and the pickers set that. Units of the seven system types, and of a type
  the manager adds, keep their base's front. The drawings were checked on screenshots at three pixel densities, as a
  single unit two columns wide and as a street of six shops under flats; see §17.4.

### 17.4 The drawings

Each is CSS shapes in the elevation's two inks (grey wall, dark openings, `foreground` at an alpha for trim, a
`lucide-react` glyph on the sign) — tokens only. The stage is a centred box no wider than 1.9 times its height, so a
unit one column wide and four draw the same dome. A bakery and its oven, a workshop and an atelier are four
drawings: the oven shows its mouth and chimney, the bakery its shelf of loaves. Eleven public types on a glazed office
front (مدرسة with its flag, شركة كهرباء with louvred cabinets, مسجد with dome and minaret, كنيسة with a bell tower and
a gabled nave …), two health, ten shop fronts, four workshops and works. A place of worship is billed as an office,
whatever it is drawn as.

`building-unit-picker`'s own «إضافة وحدة» (a census unit added from a citizen's مبنى card) offers the same types and
sends the chosen one's id, and its tiles name a unit by its type (BF-82, D3-665). Not covered: the ledger's, the map's and the dashboard's unit-type breakdowns (they read the base), and the type's own fee.

**On the card (0128, BF-22; decision D2 of 2026-12-01).** `property_entries.unitTypeId` and
`building_units.unitTypeId` hold the type a card's unit, or a card line, was filed as: nullable, RESTRICT to
`unit_types`, indexed. NULL is read as the system type of the row's own `unitType`, so no card was backfilled and
every card keeps its meaning. A notice aimed at a real type reaching a card is BF-24.

**Written by the citizen form (BF-23, 2026-12-06).** Each مبنى line picks its «نوع الوحدة» from the same list the
matrix uses, the types whose base the card may itemise, and a منزل card picks one only when the municipality keeps
more than one type on «منزل مستقل». The server decides the base from the type (`resolveCardUnitTypes`,
`citizens/card-unit-types.ts`, on a filing and an edit): a line linked to a census unit takes that unit's type, read-only
on the form; a type switched off stays on the line that has it and is refused on a new one; a base sent alone (an older
client, a device with no list) is filed under its system type, or keeps the type the stored line has on that base. The
import reads «نوع الوحدة» by a type's Arabic or English name, else by a base's label. The list is kept on the device
for an inspector with no network, as the building types are.

Tests: `infrastructure/prisma/unit-types.integration.spec.ts` (0109: the system rows against the SQL enum,
the backfill, the trigger, the keys), `features/buildings/unit-types.spec.ts` (the resolver),
`features/buildings/unit-types.integration.spec.ts` (a unit filed under its type, the base taken from it, an
inactive type, the fill on the next save, blueprints and inline units, the fixed bases, the audit rows),
`lib/unit-types.test.ts` (the options a picker offers), `route-inventory.spec.ts`.

## 18. A vacancy confirmed for its year, and two occupants in one flat (billing sprint, 2026-12-03)

Two rules the billing sprint added to the census's own (docs/billing-charges-plan.md §3.4 and §4; open-decisions §32).

- **«تأكيد الشغور» counts for the calendar year it was observed in (BF-2A, D8).** It lapses on 31 December, Beirut's
  calendar, and a «شاغرة» or «قيد الإنجاز» flat with no confirmation of the year has its occupancy fee held for review,
  whatever the owner says (`unprovenVacancy`, shared `unit-status-rule.ts`). A holding with no census unit stated
  «شاغرة» is never proven. The rule is judged on a day, so it never opens a «تعارض في حالة الوحدة» case; it is seen in
  «قوائم العمل الميداني» › «شغور بحاجة إلى تأكيد» (`GET buildings/vacancies-to-confirm`, `census-worklists.ts`), lapsed
  confirmations first, and counted per building in «ملاحظات الجودة» (`VACANCIES_TO_CONFIRM`).
- **Renewing.** «تأكيد الشغور» on a flat whose confirmation lapsed ends last year's row `RENEWED` (0126) and writes this
  year's, carrying the first one's `previousUnitStatus`, so «إلغاء التأكيد» on the renewed one still puts back what the
  flat said before any of them. The matrix and the drawer offer «تجديد تأكيد الشغور» on a lapsed one; a second
  confirmation in the same year is still `UNIT_VACANCY_ALREADY_CONFIRMED`.
- **The inspector reports; the office confirms (D-5, D8c).** A field inspector's «تأكيد الشغور» is written as a report
  (`awaitingConfirmation`, FX-24): the flat reads «شاغرة», but nothing is billed or let off until SUPER_ADMIN,
  ADMINISTRATIVE_OFFICER or COLLECTOR confirms it. On screen (FX-25) the inspector's action is «الإبلاغ عن شغور»; a
  standing report is «شاغرة — بانتظار تأكيد البلدية» with its reporter and day, the cell amber, and never «شاغرة مؤكدة»
  (`vacancyReport`, `surveyStatusLabel`, `cellBadge` in `building-unit-forms.tsx`); a confirming role's «تأكيد الشغور»
  confirms it in place, the reporter's day shown rather than asked. «شغور بحاجة إلى تأكيد» lists reports with their day
  and reporter and counts them. The census map's colour and filter still read the survey state alone, so a reported
  flat shows there in the «شاغرة مؤكدة» colour (left for a later ticket).
- **Two occupants in one flat are a conflict (BF-60).** Two current مستأجر spells, or a مستأجر beside a شاغل بتسامح,
  raise `SEVERAL_OCCUPANTS` in `settleUnitStatus`: the flat's «تعارض» case asks a person to end the spell that is not
  the occupancy (a couple or flatmates on two files are one occupancy), and its occupancy fee is held until then.
