# «إصدار رسم جديد»: review of the form, and a plan for the four requests

Checked against the code on `develop@5bf5856a` on 2026-11-26. The fee wizard, the unit types
(0109–0111) and the building types (0106) are the same on `main`, which has carried all three since
the release of 2026-11-22 (#189, #193). This is a read-only review: no code was changed and no
production data was read.

The request asked for four things:

1. the unit and building types the manager creates, offered under «نوع العقار»;
2. «نوع الإشغال» with شاغل / شاغر;
3. a clear calculation level (العقار or الوحدة), and «الرسم المترتب على» displayed per method;
4. two answers: whether the payer is chosen or inferred, and how «عدد المواطنين» is counted.

Section 0 gives the short answers. Sections 1 and 2 explain how the form and the billing behind it
work today, field by field and step by step, because every answer depends on them. Sections 3 to 7
take the requests one at a time. Section 8 is the implementation plan, and section 9 lists the
decisions needed before coding.

---

## 0. The short answers

| # | Request | What the code does today | What is left |
|---|---|---|---|
| 1 | Custom unit and building types under «نوع العقار» | **Not offered.** «نوع العقار أو الوحدة» on the scope step is a fixed list of 11 values (4 property types and 7 base unit types) from `FEE_TARGET_CATEGORY`. The 27 default types (مسجد، مدرسة، صيدلية…) and any type the manager adds do not appear. Billing reads only a unit's **base** type, so ticking «مكاتب» also charges every mosque, school, bank and police station, because they are all filed on the base مكتب. | Already decided in principle (decision 7, 2026-11-21: *a custom type's fee is set on the fee notice, which picks the type as a target*). It is the deferred phase. Buildable without a migration. Building types: no decision on record. |
| 2 | «نوع الإشغال»: شاغل / شاغر | **Already built** (2026-10-27): «الوحدات المشمولة» with three options, الشاغلة / الشاغرة / الكل, on the details step. It is the short form of the six «حالة الوحدة» boxes on the scope step. It is hidden under «مبلغ ثابت». | Mostly wording. The name «نوع الإشغال» is already used for a different field, so it should not be reused here. Three real gaps (section 4.3). |
| 3a | Calculation at the property or the unit level | **Always per unit** for the three rate bases, and **per person** for the flat amount. «العقار» in the category list is a **filter**, not a level: ticking «مبانٍ» charges each unit inside buildings, not each building. No per-property basis exists. | Say the level on screen. A per-property basis would be a new feature and a council decision (section 5.4). |
| 3b | «الرسم المترتب على» shown per method | This is the existing bearer field, labelled «الرسم مترتّب على», with two choices: الشاغل / المالك. It is shown for the three rate bases, identically for each, and hidden under «مبلغ ثابت». | Show what the choice means for the chosen method, including a line under «مبلغ ثابت» instead of nothing. This revisits a decision of 2026-10-27 (section 5.3). |
| 4a | Is the payer (مالك / مستأجر / شاغل بتسامح) chosen or inferred? | **Both, at two levels.** The notice chooses one of **two** bearers, الشاغل or المالك. For each unit, the person who pays is **inferred** from that person's card (مالك / مستأجر / شاغل بتسامح) and the owner's «حالة الوحدة». There is deliberately no third bearer (open-decisions §12). The status boxes can narrow a notice to tenants only, for example, behind a warning. | Nothing required (section 6). |
| 4b | How «عدد المواطنين» is counted | The preview shows «فواتير المواطنين»: the citizens whose **own** bill is above zero. It also shows «فواتير وحدات مشتركة», which counts units, not people. The number of people the notice reaches is computed but never shown. | Nine edge cases today, seven more with the new rules (section 7). Optional, small fixes. |

---

## 1. The form as it stands

**Where it lives:** the route `fees/new` renders `IssueFeeForm`
([issue-fee-form.tsx](../apps/frontend/components/admin/issue-fee-form.tsx)). Its pieces are:

- the draft and payload rules: [fee-notice-draft.ts](../apps/frontend/lib/fee-notice-draft.ts);
- the scope step: [notice-scope.tsx](../apps/frontend/components/admin/fees/notice-scope.tsx);
- the review step: [notice-review.tsx](../apps/frontend/components/admin/fees/notice-review.tsx);
- the preview: [notice-preview.tsx](../apps/frontend/components/admin/fees/notice-preview.tsx).

**Who can use it:** the manager and the accountant (`FEE_ISSUE_ROLES`).

**Steps:** four («التفاصيل» → «جدول الفئات» → «النطاق» → «المراجعة»). «جدول الفئات» appears only
under «حسب فئة المساحة».

**How refusals work:** each step is checked against the server's own schema when «التالي» is
pressed. A refused field is named in a toast, and the focus goes to that field.

### 1.1 Step «التفاصيل»: two rows

**Row «الرسم»**

| Field (label on screen) | Control | Values | Default | Shown |
|---|---|---|---|---|
| نوع الرسم / الفاتورة | `BillTypeSelect`: a title used before, or a new one | 3–120 characters | empty | always |
| طريقة الاحتساب | select | مبلغ ثابت لكل مواطن (`FLAT`) · المبلغ × عدد الوحدات (`PER_UNIT`) · المبلغ × إجمالي المساحة (م²) (`PER_AREA`) · حسب فئة المساحة (جدول الفئات) (`TIERED_AREA`) | `FLAT` | always |
| المبلغ / السعر لكل وحدة / السعر للمتر المربع (the label follows the basis) | amount in ل.ل | above 0. Every notice is in pounds | empty | not under `TIERED_AREA`: a note says the money is in the bracket table on the next step |
| **الرسم مترتّب على** | two cards: **الشاغل** / **المالك** (titles only, by the user's decision of 2026-10-27) | `OCCUPANT` / `OWNER` | الشاغل | hidden under `FLAT`. The value is kept, so switching to `FLAT` and back does not lose it ([issue-fee-form.tsx:470](../apps/frontend/components/admin/issue-fee-form.tsx#L470)) |
| **الوحدات المشمولة** | segmented control: **الشاغلة / الشاغرة / الكل** | writes the same `unitStates` as «حالة الوحدة» on the scope step | follows the bearer: الشاغلة for الشاغل, الكل for المالك | hidden under `FLAT` ([issue-fee-form.tsx:499](../apps/frontend/components/admin/issue-fee-form.tsx#L499)) |

**Row «الاستحقاق والتحصيل»**

| Field | Values | Default |
|---|---|---|
| تاريخ الاستحقاق | a date, required | none |
| الدورية | `ONCE` / `MONTHLY` / `HALF_YEARLY` / `ANNUALLY` | `MONTHLY` |
| تعليمات الدفع / ملاحظات | text, at most 1,000 characters | empty |

Two rules sit behind these fields:

- **The bearer resets the statuses.** Changing the bearer resets the statuses to that bearer's
  default, because the draft's `unitStates` becomes `null` (line 266).
- **Scope changes clear the confirmation.** Any change to the basis, bearer, audience, categories,
  statuses or residences clears the scope confirmation (line 268).

### 1.2 Step «جدول الفئات» (`TIERED_AREA` only)

The bracket table has one row per bracket:

- a code and a label;
- the base unit types it prices;
- a level count;
- a range in whole square metres, both ends included on screen;
- an amount.

Beside the rows, the step offers:

- a nine-bracket template;
- «أضف فئة»;
- «مدّ الفئة», which adds a row for a duplex or triplex.

The table is checked by `feeMatrixSchema`: no gap and no overlap per unit type and level count. Its
unit types are the **base** enum (`PRICED_UNIT_TYPES`, [fee-notice-draft.ts:86](../apps/frontend/lib/fee-notice-draft.ts#L86)).

### 1.3 Step «النطاق»: who the notice reaches

| Row | Control | Default | Shown |
|---|---|---|---|
| لمن يصدر الإشعار | cards: **جميع المكلَّفين** / **مواطن محدّد** (the second opens `CitizenPicker`) | جميع المكلَّفين | always |
| حالة الوحدة | six checkboxes: مشغولة من المالك (أو لم تُسجَّل حالتها) · مؤجرة · مشغولة بتسامح · مسكن موسمي · شاغرة · قيد الإنجاز. Under each box: «يدفعها المالك / المستأجر عن عقده / الشاغل بتسامح» for the bearer chosen (`payerOf`, [notice-scope.tsx:34](../apps/frontend/components/admin/fees/notice-scope.tsx#L34)), and a warning under شاغرة and قيد الإنجاز when the bearer is الشاغل | the bearer's own: الشاغل → the first four. المالك → all six (`defaultUnitStates`) | not under `FLAT` |
| نوع الإقامة | four checkboxes: مقيم · غير مقيم · تركة · جهة أو وقف | all ticked | «جميع المكلَّفين» only |
| **نوع العقار أو الوحدة** | «الكل», then a group **«العقار»** (مبانٍ، منازل، أراضٍ، خيم) and a group **«الوحدة»** (شقق سكنية، منازل مستقلة، عيادات، مكاتب، محلات تجارية، مستودعات، كراجات). Under `TIERED_AREA`, a button «مطابقة جدول الفئات» ticks the types the table prices | all ticked, which means everyone | «جميع المكلَّفين» only ([notice-scope.tsx:153](../apps/frontend/components/admin/fees/notice-scope.tsx#L153)) |

The two groups come from one fixed list. `PROPERTY_CATEGORIES` (the first four) and `UNIT_CATEGORIES`
(the remaining seven) are both cut from `FEE_TARGET_CATEGORY`
([notice-scope.tsx:23](../apps/frontend/components/admin/fees/notice-scope.tsx#L23),
[fee.schema.ts:118](../packages/shared-schemas/src/fee.schema.ts#L118)). Nothing on this step reads
the unit-type list or the building-type list.

Below the step, warnings appear as the boxes are ticked (`feeScopeWarnings`):

- an occupancy fee on empty units (`UNOCCUPIED_CHARGED`);
- a status the law charges left out (`STATE_LEFT_OUT`);
- a kind of file left out (`RESIDENCE_LEFT_OUT`).

### 1.4 Step «المراجعة»

- **The figures, pinned at the top**, from a fresh preview that runs the same planner the issue runs
  (`POST fees/notices/preview`): **فواتير المواطنين**, **فواتير وحدات مشتركة** (only when there are
  any) and **الإيراد المتوقع**. The number of people targeted is used only to show «لا يطال هذا الرسم
  أحداً» when it is 0 ([notice-preview.tsx:131](../apps/frontend/components/admin/fees/notice-preview.tsx#L131)).
- **«الرسم», read back:** title, basis, rate with its unit, **«الرسم مترتّب على»** (not under `FLAT`),
  frequency, due date.
- **The bracket table**, with each bracket's unit count and subtotal from the preview.
- **«النطاق», read back:** «يُطبَّق على», the statuses (not under `FLAT`), the kinds of file.
- **«ما لا يُحتسب في هذا الإشعار»:** the uncharged units by reason, the shared units whose brackets
  disagree, and the citizens who cannot be assessed, by name.
- **«قبل الإصدار»:**
  - a confirmation for duplicate notices;
  - a warning for a town-wide notice;
  - a confirmation for the scope warnings.

  «إصدار المطالبات» stays off until the preview has answered and every confirmation is given.

### 1.5 What the form sends

`noticePayload` ([fee-notice-draft.ts:474](../apps/frontend/lib/fee-notice-draft.ts#L474)) builds the
one body that both the preview and the issue send:

- **Target:** every one of the 11 categories ticked → `targetType: ALL_CITIZENS`. One ticked →
  `BUILDING_CATEGORY` with `targetCategory`. Several → `BUILDING_CATEGORY` with `targetCategories`.
  «مواطن محدّد» → `INDIVIDUAL_CITIZEN` with `targetCitizenId`, and no categories or kinds of file.
- **Statuses:** `unitStates` is sent only when it differs from the bearer's default, and never under
  `FLAT`.
- **Kinds of file:** `residences` is sent only when one is left out.
- **Money:** under `TIERED_AREA`, `amount` is 0 and the table is sent. Under any other basis there
  is no table.
- **On issue:** the retry key, the confirmed warnings and the confirmed duplicates.

The server stores the categories, statuses and kinds of file in `fee_notices.scope`, a JSONB column
(0100). It stores only what departs from the defaults.

---

## 2. What the server does with a notice

All of it is in [fees.service.ts](../apps/backend/src/application/features/fees/fees.service.ts) and
[billable-unit.ts](../apps/backend/src/domain/entities/billable-unit.ts). The preview and the issue
share one planner (`planNotice`, line 1706), so the figures shown are the ones billed.

### Step 1: who is targeted (`resolveTargets`, line 2927)

- **One named citizen:** that file, if it is open.
- **Everyone:** every active citizen file. A flat amount leaves out estates and institutions
  (line 2963). «نوع الإقامة» narrows it.
- **Categories:** active citizens who hold, **on any of their registrations**, a current card of
  that property type, or a current card, unit line or census unit of that unit type, or who hold a
  current occupancy on a census unit of that type (`categoryHolderWhere`, line 3000). This is
  deliberately a superset, so nobody who should pay is missed. The assessment then decides who owes.

### Step 2: a flat amount stops here (`assessTargets`, lines 3089 and 3101)

- **To everyone:** the amount, once per person.
- **To categories:** the amount, once per holder. A holder pays nothing only when every unit they
  hold of those categories is exempt, uninhabitable, or paid by the responsible co-owner
  (`flatCategoryCharge`, line 938).

The bearer, the statuses and the review hold play **no part** under a flat amount.

### Step 3: what each person holds (`holdingsOf`, line 3178)

- **The latest registration only** (line 3217), and on it only the current cards and current unit
  lines.
- **The census unit wins.** Each unit line prefers its census unit's type, area and status (P2-T8).
- **A مبنى card with no lines** takes the person's current occupancies in that building, one card
  per building.
- **A منزل card** finds its structure's one unit.
- **The status is settled.** A stored status that lags behind who is registered is replaced by the
  status the rule settles on (`settleUnitStatus`, line 3417).

### Step 4: flatten (`billableUnits`, billable-unit.ts:374)

- One row per unit, whatever shape the card stores it in.
- The structural floors (طابق أعمدة، طابق فارغ) are removed.
- A مبنى nobody surveyed stops the person's assessment («لم تُجرد وحداته»), except under
  `TIERED_AREA` (D10).

### Step 5: each unit, in this order (`assessCitizen`, line 546)

| Order | Test | Effect |
|---|---|---|
| a | Category (`unitMatches`, line 298) | مبانٍ / منازل / أراضٍ / خيم are compared with the card's **property type**. The seven unit categories are compared with the unit's **base type**. |
| b | «معفاة من الرسوم» on the first day of the period | off the bill, whoever bears it; counted |
| c | Under review (the unit's records disagree) | held, under **الشاغل** only; counted |
| d | «غير صالحة للسكن» | off the bill under any bearer; counted |
| e | «حالة الوحدة» (`inScope`, line 360) | a status the notice does not charge is out; counted by status |
| f | The bearer (`bearsFee`, line 345) | whether *this* person pays *this* unit (section 6) |
| g | `TIERED_AREA` | priced by bracket (type, levels, area). A unit charged to 2+ people later becomes one shared bill. |
| h | `PER_UNIT` / `PER_AREA` | a co-owner's part (equal, by أسهم, or the responsible owner); area required under `PER_AREA`; a duplex weighed in roofs under `PER_UNIT` |

### Step 6: the bill

- The amount is the rate × units (or m²), rounded to the pound.
- **One bill per person per notice per period**, whatever they hold. The breakdown is stored on the
  bill.
- Under `TIERED_AREA`, a shared unit gets **one bill per unit**, payable by any of its people.

---

## 3. Request 1: the manager's unit and building types under «نوع العقار»

### 3.1 Today

- **What the manager can create.** The manager adds unit types on «أنواع الوحدات»
  (`buildings/types?tab=units`) and building types on «أنواع المباني».
- **How many unit types exist.** Every municipality has 7 system unit types (one per base) and 27
  default types: 11 public and worship on base مكتب, 2 health on عيادة, 10 shops on محل, 4 workshops
  on مستودع ([0110](../apps/backend/src/infrastructure/prisma/tenant/migrations/0110_default_unit_types/migration.sql)).
  The manager can add more.
- **What billing reads.** A unit keeps the base in `units.unitType`, and **fees, brackets and the
  census read only that base**. The type itself is `units.unitTypeId`
  ([schema.prisma:1563](../apps/backend/src/infrastructure/prisma/tenant/schema.prisma#L1563)).
- **What the form offers.** Nothing on the form reads the type list. The scope step's 11 boxes are
  hard-coded.

The practical effect:

- **The base boxes pull in every type on that base.** «مكاتب» charges every مسجد، كنيسة، مدرسة،
  سرايا، مخفر، مصرف…, and «محلات تجارية» charges every صيدلية and محطة وقود.
- **No notice can be aimed at one type.** A notice cannot target «محطات الوقود» alone.
- **The building types are not read either.** The building-types work states it plainly: «No fee
  reads a building's type».

### 3.2 What is already decided

From [building-census-plan.md §17.1](../docs/building-census-plan.md), 2026-11-21:

- **Decision 6:** a custom type follows its base by default, and *may later carry a fee of its
  own*.
- **Decision 7:** *the type's own fee is set **on the fee notice** (the notice picks the custom type
  as a target), not stored on the type. A later phase.*
- **Decision 9:** one flat list on screen. No base is shown and no system or municipality badge.

From the fees spec: open question **O1** («Fixed amounts for designated entities (a school, a gas
station): which unit field identifies them?») is now answerable. The field is `units.unitTypeId`.

So request 1 is decision 7's phase. The direction is settled; what follows are the design details
and one new question (building types).

### 3.3 The data limits the design must respect

1. **A custom type exists only on a census unit.** `building_units` (a card's line) and
   `property_entries` (the card) keep the base and no type id (§17.4: *not covered: a custom type on
   a citizen's property card*). A unit that billing finds only on a card has no type id:
   - a line not linked to a census unit;
   - a منزل with no census structure;
   - land or a tent.

   Such a unit can only be read as its base's system type. A mosque that was never put on the census
   matrix is, to billing, an office.
2. **`units.unitTypeId` is nullable.** It was backfilled by 0109 and is filled again on the next
   save, but it is not guaranteed. A census unit with NULL must also fall back to its base's system
   type.
3. **A type can be switched off but is never deleted.** A switched-off type keeps its units. Those
   units must stay targetable.
4. **`holdingsOf` does not read `unitTypeId` today**, in any of its three unit reads (lines 3275,
   3314, 3372). It has to.

### 3.4 Two designs, and the recommendation

**A. The list is the types (recommended).** «الوحدة» shows the unit-type list itself, one box per
type, as «أنواع الوحدات» shows it (decision 9). «العقار» keeps its four property types.

- **Meaning of a box:** ticking a type means "units filed as this type". A unit with no type id
  counts as its base's system type, so «مكتب» means "offices", not "everything billed as an office".
- **What changes for an old notice:** «مكاتب» no longer brings in the mosques. That is the point of
  the request. Old notices that stored a base category keep the old, wide meaning.
- **Shape:** one list and one meaning, matching decision 9.

**B. Bases, with types nested under them.** Keep the seven base boxes and add each type under its
base.

- **Meaning of a box:** a base box still means "the base and every type on it".
- **Cost:** two meanings in one list, a base visible on screen (contrary to decision 9), and more
  ways to tick the same unit twice.

Recommendation: **A**.

### 3.5 What changes, file by file (design A)

No migration: `fee_notices.scope` is JSONB, and its only constraint is that it is an object (0100).

**`packages/shared-schemas/src/fee.schema.ts`**

- **Scope schema:** `feeNoticeScopeSchema` gains `unitTypeIds` (distinct uuids, at least 1).
- **Notice fields:** `feeNoticeFields` gains `targetUnitTypeIds`.
- **Rules:** `refineFeeNotice` allows the new key with `BUILDING_CATEGORY` only. A category notice
  needs property categories, unit types, or both. A unit matches if it matches **any** of them.
- **Defence for later keys:** make the scope schema strict, so a build that meets a key it does not
  know refuses the notice instead of dropping the filter (section 3.6, risk 1).

**`apps/backend/src/domain/entities/billable-unit.ts`**

- `unitTypeId` on `LinkedUnit`, on `occupiedUnits` and on `BillableUnit`. It is carried from the
  census unit, and is null for a card-only unit.

**`apps/backend/src/application/features/fees/fees.service.ts`**

- **`holdingsOf`:** select `unitTypeId` on the line's unit, the occupancy's unit and the منزل's
  sole unit. Read the type list once per run (`loadUnitTypes`, `buildings/unit-types.ts`) to resolve
  "no type id → the base's system type".
- **`unitMatches`:** a third test, the unit's effective type id among the ticked ids.
- **`categoryHolderWhere`:** a branch for type ids. It finds:
  - census units with that `unitTypeId` (through card lines and occupancies);
  - for a **system** type, also every card or line with that base and no census type.

  This keeps targeting a superset. Missing a card-only office would bill its holder nothing, and
  nothing would report it: the silent direction that comment at line 3031 warns about.
- **`unsurveyedCanMatter`:** true unless every ticked type's base is منزل مستقل.
- **Scope storage:** `storedScope` and `scopeOf` store and read the ids. `categoriesOf` becomes a
  scope object passed through `assessTargets`, `assessCitizen` and `flatCategoryCharge`.
- **`issue` and `previewNotice`:** refuse an id that is not a unit type (`UNIT_TYPE_NOT_FOUND`
  exists). The `FEE_ISSUED` audit row carries the ids.
- **`replayNotice`:** compares the ids as a set, as it does the categories.

**`apps/backend/src/application/features/fees/duplicate-notice.ts`**

`sameTarget` must see overlap by type and by base. Otherwise a notice on «مكاتب» (base, old meaning)
and one on «مسجد» bill the same mosques twice, and no duplicate warning fires.

**`apps/backend/src/application/features/fees/correction-bills.service.ts`**

`categoryHolders` takes the ids.

**`apps/frontend/components/admin/fees/notice-scope.tsx`**

- «الوحدة» reads `useUnitTypes`: active types, plus switched-off types that still have units.
- The types are ordered with `compareUnitTypes` and named with `unitTypeName`.
- The step needs loading and failure states.
- «مطابقة جدول الفئات» ticks every type whose base the table prices.

**`apps/frontend/lib/fee-notice-draft.ts`**

- The draft gains `unitTypeIds`.
- «الكل» stays "everyone".
- `noticePayload` sends `targetCategories` (property types) and `targetUnitTypeIds`.

**`apps/frontend/components/admin/fees/notice-review.tsx`**

«يُطبَّق على» names the types.

**`apps/frontend/messages/{ar,en}.json`**

The new copy, in both locales.

**Deliberately left alone:** the bracket table keeps base types. A school is priced by the office
bracket when a notice targets «مدارس». A school priced differently from an office is a separate
notice on «مدرسة» with its own rate, which is what decision 7 describes.

### 3.6 Risks

1. **Rolling back drops the filter.** `feeNoticeScopeSchema` is a plain `z.object`, which drops keys
   it does not know. Rolled back to today's build, a recurring notice on «مسجد» would be billed
   every night as a notice on *every* category it still names, or on everyone. Either follow 0100's
   rule (roll back past this release only with no such notice active, written in the PR), or ship a
   strict reader one release ahead of the writer.
2. **Card-only units of a custom type are billed as their base.** Before release, count on
   production (through `prod_ro`) how many billable lines have no census unit, by base. That says
   how many mosques, schools and shops the type filter cannot see.
3. **A unit retyped mid-period can be billed twice.** Moved from «مكتب» to «مسجد», it can be billed
   by two notices in one period under `PER_UNIT`, `PER_AREA` or `FLAT`. Decision D8's per-unit guard
   exists for `TIERED_AREA` only (billing audit finding 2).

### 3.7 Building types: an open question

Building types (0106) sit on a census **building** (`buildings.buildingTypeId`). «نوع العقار» on the
form is the **card's** property type (مبنى / منزل / أرض / خيمة), which every card has.

A building type could be offered as a target, matching units whose census building has that type.
The cost:

- land, tents and every card without a census building never match;
- no fee reads a building's type today;
- a building type and a unit type can disagree (a «مجمع تجاري» with flats).

**Recommendation:** ship unit types first, and ask whether building types are wanted as targets at
all (section 9, question b).

---

## 4. Request 2: «نوع الإشغال», شاغل / شاغر

### 4.1 It exists

**The short control.** «الوحدات المشمولة» on the details step offers الشاغلة / الشاغرة / الكل
([fee-notice-draft.ts:512](../apps/frontend/lib/fee-notice-draft.ts#L512)):

- **الشاغلة** = مشغولة من المالك + مؤجرة + مشغولة بتسامح + مسكن موسمي;
- **الشاغرة** = شاغرة + قيد الإنجاز (`UNOCCUPIED_UNIT_STATUS`);
- **الكل** = all six.

**The long control.** It writes the same value as the six boxes of «حالة الوحدة» on the scope step.
A mix ticked there selects none of the three and says «اختيار مخصّص».

**How the server reads a unit's state** (`feeUnitState`, [fee.schema.ts:285](../packages/shared-schemas/src/fee.schema.ts#L285)):

- a tenant's card is مؤجرة;
- a شاغل بتسامح's card is مشغولة بتسامح;
- an owner's card is its recorded status;
- **a status nobody recorded counts as مشغولة من المالك.**

**The defaults and warnings:**

- Under **الشاغل**, the default is الشاغلة. Choosing الشاغرة warns that an occupancy fee is being put
  on empty units, which Law 60/1988 does not levy, and then the owner pays.
- Under **المالك**, the default is الكل.

### 4.2 The name

«نوع الإشغال» is already the label of `occupancyType` on the citizen card: مالك / مستأجر / شاغل
بتسامح, a person's capacity (`labels.fields.occupancyType`, [enums.ts:165](../packages/shared-schemas/src/enums.ts#L165)).
Using the same words for «شاغلة / شاغرة» on the fee form would give one name two meanings across
the product.

The words matter too: a **unit** is شاغلة or شاغرة, and a **person** is شاغل. The form says
«الشاغلة / الشاغرة», about the units, which is correct.

**Recommendation:** keep «الوحدات المشمولة», or rename it «حالة الإشغال». Do not use «نوع الإشغال».
Section 9, question c.

### 4.3 Real gaps

1. **No effect on a flat amount.** The control is hidden under «مبلغ ثابت», because a flat amount is
   charged per person and never asks the register what anyone holds. "A flat cleaning fee on every
   occupying household" cannot be expressed. Open-decisions §12 already notes that "a flat annual
   charge on property owners is not currently expressible". If wanted, the rule would be: under
   FLAT, charge a person once when they bear at least one unit in scope. That is a product decision
   (section 9, question d).
2. **«مسكن موسمي» counts as occupied**, so an owner abroad pays the occupancy fee. The enum says
   why: an Advisory Board opinion (725/2003) presumes occupancy until a vacancy declaration is
   filed. A clerk choosing الشاغلة / الشاغرة will not guess this. One line under the control should
   say it.
3. **Vacancy is the owner's word, and it never lapses.** «شاغرة» needs no «تأكيد الشغور», and
   nothing ends it at the year's end. This is finding 5, High, of the billing audit of 2026-11-14,
   still untriaged. Adding a prominent شاغل / شاغر choice makes this gap more consequential, not
   less.

### 4.4 Plan

Frontend only:

- the name (section 9, question c);
- the line about «مسكن موسمي»;
- the readout in section 5.3.

Gap 1 needs a decision first. Gap 3 belongs to the billing audit's triage.

---

## 5. Request 3: the calculation level, and «الرسم مترتّب على» per method

### 5.1 The level today

| Basis | What one charge is for | Who gets the bill |
|---|---|---|
| مبلغ ثابت | **a person**: the amount once, whatever they hold | each targeted person |
| المبلغ × عدد الوحدات | **a unit**: rate × units, a duplex weighed in roofs, a co-owner's part | one bill per person, summing their units |
| المبلغ × إجمالي المساحة | **a square metre of a unit**: rate × m² | one bill per person |
| حسب فئة المساحة | **a unit**: its bracket's amount | one bill per person; a unit with 2+ payers gets its own shared bill |

There is **no property level.** Two things on the form look like one and are not:

- **«العقار» in «نوع العقار أو الوحدة»** is a filter on the card's type. «مبانٍ» under
  `PER_UNIT` charges each flat inside buildings, not each building.
- **«رقم العقار»** appears on the bill's lines as a label only.

### 5.2 «الرسم مترتّب على» today

- It is the bearer: **الشاغل** or **المالك**, two cards with titles only.
- It is shown, identically, for the three rate bases, and is absent under «مبلغ ثابت».
- What the choice means is said in one place: under each «حالة الوحدة» box on the next step
  («يدفعها المالك / المستأجر عن عقده / الشاغل بتسامح»).
- The review repeats only the bearer's name.

The cards are bare by **the user's decision of 2026-10-27**: the paragraph under each crowded the
step, and the meaning is said where it takes effect (comment at [issue-fee-form.tsx:452](../apps/frontend/components/admin/issue-fee-form.tsx#L452)).
Any change here revisits that decision.

### 5.3 Proposal: one readout line that follows the basis

Add one line under «طريقة الاحتساب» (the level), and one line under the bearer cards (who pays),
computed from the draft. Neither line is a static paragraph.

| Basis | Level line (new) | «الرسم مترتّب على» |
|---|---|---|
| مبلغ ثابت | «يُحتسب على المواطن: مبلغ واحد لكل شخص مشمول، أياً كان ما يحوزه» | a read-only line instead of the cards: «على كل مواطن مشمول — والجهات والتركات لا تُكلَّف بمبلغ ثابت على الجميع» |
| المبلغ × عدد الوحدات | «يُحتسب على الوحدة: السعر × عدد الوحدات (الدوبلكس بمعامل السقوف)» | the cards, plus a line from the ticked statuses. Under الشاغل: «يدفع المالكُ عن مسكنه، والمستأجرُ والشاغلُ بتسامح عمّا يشغلانه؛ لا شيء على الوحدات الشاغرة». Under المالك: «يدفع المالكُ عن كل ما يملكه، مشغولاً أو شاغراً؛ لا شيء على المستأجر». Plus, when co-owners exist: «تُقسم الوحدة المشتركة بين مالكيها» |
| المبلغ × إجمالي المساحة | «يُحتسب على الوحدة: السعر × مساحتها (م²)» | as above |
| حسب فئة المساحة | «يُحتسب على الوحدة: رسم فئة مساحتها من الجدول» | as above, with «الوحدة المسجّل عليها أكثر من مكلَّف تصدر لها فاتورة مشتركة واحدة» in place of the split |

- **Where it repeats:** the review's «الرسم مترتّب على» row shows the same sentence.
- **Where it comes from:** both lines are pure functions of `basis`, `bearer` and `unitStates`, in
  `lib/fee-notice-draft.ts`, unit-tested, with copy in next-intl messages.
- **Server:** no change.

### 5.4 A per-property basis: only if a fee needs it

Charging per العقار would be a fifth basis, for example `PER_PROPERTY`: rate × the properties a
person holds. It needs:

- a definition of "property": رقم العقار (the parcel), the card, or the census building, which give
  different counts for a person with two flats in one building;
- a `FeeBasis` enum value in its own migration PR, merged first;
- its branch in `assessCitizen`, the preview, the correction bills and the duplicate guard.

It meets the bar open-decisions §11 sets for every basis: the by-law behind it, named first.
**Recommendation:** do not build it until a named fee needs it (section 9, question e).

---

## 6. Question 4a: is the payer chosen or inferred?

**Both, at two levels.** The notice chooses **who bears the fee**, الشاغل or المالك (`FEE_BEARER`,
[fee.schema.ts:229](../packages/shared-schemas/src/fee.schema.ts#L229)). **Which person** pays each
unit is then inferred. Nobody picks «المستأجر» or «الشاغل بتسامح» by name.

The inference reads two facts per unit:

1. **The capacity on the card that brought the unit in:** مالك، مستأجر or شاغل بتسامح
   (`occupancyType`). Each person files their own card, so one flat appears on its owner's card and
   on its tenant's.
2. **The owner's «حالة الوحدة»**, settled against who is registered (`settleUnitStatus`).

| Card the unit is on | Owner's «حالة الوحدة» | Bearer الشاغل (default statuses) | Bearer المالك (default statuses) |
|---|---|---|---|
| مالك | not recorded, or مشغولة من المالك | **المالك** pays | **المالك** pays |
| مالك | مسكن موسمي | **المالك** pays (counts as occupied) | **المالك** pays |
| مالك | مؤجرة | the owner does not (the tenant pays on his own card) | **المالك** pays |
| مالك | مشغولة بتسامح | the owner does not (the شاغل بتسامح pays) | **المالك** pays |
| مالك | شاغرة / قيد الإنجاز | **nobody** (out of scope). Ticked behind a warning: the owner | **المالك** pays |
| مستأجر | (counts as مؤجرة) | **المستأجر** pays | not charged: a tenant owns nothing |
| شاغل بتسامح | (counts as مشغولة بتسامح) | **الشاغل بتسامح** pays | not charged |

Several rules apply **before** this table:

- **«معفاة من الرسوم»:** nobody pays.
- **«غير صالحة للسكن»:** nobody pays.
- **Under review:** under الشاغل the fee is **held**. The cases ([unit-status-rule.ts:62](../packages/shared-schemas/src/unit-status-rule.ts#L62)):
  - «مؤجرة» or «مشغولة بتسامح» with nobody registered (`LET_WITHOUT_OCCUPANT`);
  - «شاغرة» with someone registered (`VACANCY_WITH_OCCUPANT`);
  - the owner's card disagreeing with the unit (`OWNER_STATEMENT_DIFFERS`).
- **Several owners:**
  - under `PER_UNIT` and `PER_AREA` each pays their part: equal by default, by أسهم, or one
    responsible owner;
  - under `TIERED_AREA` one shared bill that any of them may pay;
  - under a flat amount each owner pays in full (decision of 2026-10-08), unless one responsible
    owner pays.

**Can a notice charge only the tenants?** Yes, without a new bearer. Under الشاغل, tick «مؤجرة» alone
in «حالة الوحدة». The owners' let flats are already theirs to skip, and a tenant's card counts as
مؤجرة. The step then warns that a status the law charges was left out, and the clerk confirms it.
«مشغولة بتسامح» alone charges only the شاغلين بتسامح.

**Why there is no third bearer:** a value meaning "charge everyone who holds it" was the old
behaviour. It billed the landlord and the tenant for one flat, and was removed on purpose
(open-decisions §12). The form already shows the inferred payer beside each status box. Section 5.3
would show it on the details step too.

---

## 7. Question 4b: how «عدد المواطنين» is counted

### 7.1 The numbers, and where each comes from

| Number | On screen | Computed as |
|---|---|---|
| People targeted (`targetedCitizens`) | **not shown**: only «لا يطال هذا الرسم أحداً» when 0 | the length of `resolveTargets` (section 2, step 1), a deliberate superset |
| **«فواتير المواطنين»** (`billedCitizens`) | the first figure of the review | people whose **own** bill is above 0 (`plan.billable`, [fees.service.ts:1772](../apps/backend/src/application/features/fees/fees.service.ts#L1772)) |
| «فواتير وحدات مشتركة» (`sharedBills`) | shown when above 0 | shared unit bills (`TIERED_AREA`), which counts **units**, not people |
| «مواطنون تعذّر احتساب رسمهم» | a list by name | people the assessment refused (no area, unsurveyed building, أسهم missing, no roof factor) |
| «ما لا يُحتسب…» | unit counts by reason | each flat once by its census id (held, uninhabitable, exempt, paid by a co-owner, out of scope by status), **except** «غير محتسبة بحسب المكلَّف» (see E6) |
| After «إصدار» | «الفواتير» and «فواتير وحدات مشتركة» | the bills written |

### 7.2 How a person's holdings add up

- **One bill per person per notice per period.** All their matching units are summed into it
  (decision D4).
- **Only their latest registration counts.** Cards on an earlier registration are not billed by a
  rate basis (billing audit finding 10).
- **A flat with an owner and a tenant** has one payer, chosen by the bearer (section 6), so it is
  never counted twice.
- **A flat with several owners:**
  - under `PER_UNIT` and `PER_AREA` each owner has their own bill for their part, so N people are
    counted;
  - under `TIERED_AREA` there is one shared bill, which counts as one in «فواتير وحدات مشتركة»;
    the owners are not in «فواتير المواطنين» unless they owe something else.
- **Two cards on one building** take the person's occupancies there once, not once per card.

### 7.3 Edge cases today

- **E1. Targeted and billed differ, and the gap is not shown.** These people are reached but get no
  bill, and no line names them:
  - those whose latest registration holds nothing that matches;
  - those whose matching units are all out of scope, exempt, held, uninhabitable or another
    person's to pay;
  - under `TIERED_AREA`, those whose only units are shared.

  Only unit counts explain them.
- **E2. A flat amount aimed at a category bills someone who holds none of it.** Targeting reads
  every registration (line 3044) and the assessment reads the latest (line 3217). When nothing
  matches, `flatCategoryCharge` still charges the full amount (line 957). This is billing audit
  finding 3(c), High, and it is still in the code.
- **E3. A flat amount aimed at a category ignores the bearer and the statuses.** The owner and the
  tenant of one shop each pay it (finding 3(b)). Co-owners each pay in full (finding 3(a), a recorded
  decision). The form hides the occupancy controls under «مبلغ ثابت», so the clerk cannot narrow it.
- **E4. Estates and institutions.** A flat amount to everyone leaves out estates and institutions
  (line 2963). A flat amount aimed at a category does not.
- **E5. «فواتير المواطنين» under `TIERED_AREA` undercounts the people charged.** A co-owner whose
  only unit became a shared bill has no own bill.
- **E6. «غير محتسبة بحسب المكلَّف» counts pairs of (person, unit), not flats.** It is a plain sum
  across people (line 1777). Under **المالك**, every tenant's card adds one, though the flat is
  billed to its owner. Under **الشاغل**, every let flat on its owner's card adds one, though its
  tenant pays it. It reads like unbilled flats when it is mostly flats billed to someone else.
- **E7. One bad unit stops the whole person under `PER_UNIT` and `PER_AREA`.** A unit with no area,
  an unsurveyed building, missing أسهم or a missing roof factor drops the person into the
  unassessable list. Under `TIERED_AREA` their shared units are still billed (D10).
- **E8. Two tenants registered in one flat each pay in full** under `PER_UNIT` and `PER_AREA`
  (billing audit finding 8(b); not re-run today).
- **E9. A per-unit or per-area notice to everyone counts land and tents** as units (billing audit
  finding 12).

### 7.4 What the new rules add

- **N1. A custom type is invisible on card-only units.** A mosque known only from a citizen's card
  is targeted and counted as «مكتب» (section 3.3).
- **N2. Targeting by type must stay a superset.** A system type must also reach card-only units of
  its base. Otherwise those holders are never targeted, and nothing reports it.
- **N3. Switched-off types must stay offerable.** A switched-off type with units must remain in the
  list, or its units cannot be targeted.
- **N4. A retyped unit can be billed twice in a period** by two notices, one on the old type and one
  on the new (section 3.6, risk 3).
- **N5. The duplicate guard needs updating.** It compares categories only. Notices on «مكاتب» and
  «مسجد» overlap without sharing a category, so the guard would not fire (section 3.5).
- **N6. Vacant units leave people uncounted.** Under الشاغل, someone whose only units are vacant is
  targeted, billed nothing and named nowhere. The units appear only in «شاغرة — خارج نطاق الإشعار».
  A prominent شاغل / شاغر control makes this common.
- **N7. «مسكن موسمي» is occupied.** A clerk who chooses الشاغرة expecting seasonal homes to be
  included will not find them (section 4.3).

### 7.5 Optional fixes, small, no migration

- **Count people, not only bills.** The preview could return the people the notice reaches, the
  people who owe nothing under it, and the people charged in total (own bills plus debtors on shared
  bills). The review would then show «المشمولون», «مشمولون بلا مبلغ» and «المكلَّفون». This touches
  `feeNoticePreviewResultSchema`, `previewNotice` and `PreviewFigures`.
- **Fix E6.** Count «غير محتسبة بحسب المكلَّف» by distinct unit id, as every other reason is, or
  reword it to «وحدات يدفعها غير هذا المكلَّف».

---

## 8. Implementation plan

No step below needs a migration, except the per-property basis, which waits for a decision.

| PR | Branch | Content | Depends on |
|---|---|---|---|
| 1 | `feat/fee-wizard-readout` | **Requests 2 and 3, frontend only.** The level line and the bearer readout per basis, including «مبلغ ثابت» (section 5.3); the same on the review row; the occupancy control's name and its «مسكن موسمي» line (section 4.4). Rules in `lib/fee-notice-draft.ts` with tests; copy in `messages/{ar,en}.json`. | Questions c and f |
| 2 | `feat/fee-notice-unit-types` | **Request 1, design A** (section 3.5): shared schema, `billable-unit.ts`, `fees.service.ts`, `duplicate-notice.ts`, `correction-bills.service.ts`, the scope step, the draft, the review, messages. | Question a. A production count (section 3.6, risk 2) before release |
| 3 | `feat/fee-preview-people` | Optional: the people figures and the E6 count (section 7.5). | Question g |
| — | (not planned) | A per-property basis (5.4), building types as targets (3.7), a flat amount filtered by occupancy (4.3, gap 1), custom types in the bracket table | Questions b, d, e, h |

**Tests**

- **Backend unit tests.** In `assessment.spec.ts`:
  - matching by type id;
  - the card-only fallback to the system type;
  - an old base category keeping its wide meaning;
  - a flat amount aimed at a type.
- **Backend integration tests.** `fee-notice-scope.integration.spec.ts`:
  - targets by type through card lines, occupancies and card-only units;
  - the preview and the issue agree;
  - the recurring run reads the stored ids.

  `notice-duplicate.integration.spec.ts`: base against type overlap. These run against a throwaway
  Postgres 17, never staging.
- **Frontend.** `lib/fee-notice-draft.test.ts`: the payload, «الكل», «مطابقة جدول الفئات», and the
  readout sentences per basis, bearer and statuses. `lib/messages-parity.test.ts` covers the new
  keys.
- **Rendered check.** The scope and review steps through the headless harness (UI §16.4), with a
  mocked API, in both locales.

**Docs, in the same change**

- `docs/fees-system-rearchitecture-specification.md`: a new section and decision row, and O1
  answered.
- `docs/building-census-plan.md` §17: decision 7 built.
- `apps/backend/CLAUDE.md`, `apps/frontend/CLAUDE.md`, `packages/shared-schemas/CLAUDE.md`.
- `PRODUCT.md`: a fee aimed at a unit type.

**Release**

- PR 2 changes what a stored notice means to an older build (section 3.6, risk 1). Write the
  rollback rule into the PR, as 0100 did, or ship the strict reader first.
- Before release, count on production, through `prod_ro` once the tunnel is open, the billable lines
  with no census unit, by base.
- Read the active notices to know whether any recurring notice would change.

---

## 9. Decisions needed before coding

| # | Question | Recommendation |
|---|---|---|
| a | When a unit type is ticked, does «مكتب» mean "units filed as مكتب" (design A) or "everything billed as an office" (design B)? | A: one list, one meaning, as decision 9 shows the types |
| b | Should building types («أنواع المباني») be fee targets too, beside the card's property type? | Not now. Unit types first |
| c | The occupancy control's name: keep «الوحدات المشمولة», rename to «حالة الإشغال», or «نوع الإشغال» (already the citizen card's field for مالك / مستأجر / شاغل بتسامح)? | «حالة الإشغال» or keep the current name, not «نوع الإشغال» |
| d | Should a flat amount be filterable by occupancy (charge a person once if they occupy at least one unit in scope)? | Only if a named fee needs it. It changes FLAT's rule |
| e | Is a per-property basis wanted? If so, is "property" the رقم العقار, the card, or the census building? | Not until a fee and its by-law are named (open-decisions §11) |
| f | May the bearer cards gain a one-line live readout, given the titles-only decision of 2026-10-27? | Yes: a computed line, not the old paragraph |
| g | Show the people figures and fix the «غير محتسبة» count in the preview? | Yes, small |
| h | Custom types in the bracket table (a school priced unlike an office under `TIERED_AREA`)? | Later. A separate notice on the type covers it |

---

## 10. Noticed outside this request

- **The billing audit's findings bear on these requests:** 3 (flat amount by category), 5 (vacancy
  unproven), 8 and 12. All four are untriaged. Finding 3(c) was re-checked today and is still in the
  code (`fees.service.ts:957`).
- **`feeNoticeScopeSchema` is not strict.** Any future scope key has the same rollback hazard as
  `unitTypeIds` (section 3.6, risk 1).
- **«غير محتسبة بحسب المكلَّف» is a sum of person–unit pairs** (E6). It appears in the preview and
  in the issue result.
