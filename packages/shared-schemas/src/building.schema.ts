import { z } from 'zod';
import { typeError } from './type-error';
import {
  buildingLifecycleSchema,
  damageLevelSchema,
  damageSourceSchema,
  occupancyEndReasonSchema,
  feeExemptionReasonSchema,
  occupancyRoleSchema,
  ownerBillingModeSchema,
  structureTypeSchema,
  surveyStatusSchema,
  unitStatusSchema,
  unitTypeSchema,
  vacancyBasisSchema,
  vacancyEndReasonSchema,
} from './enums';
import { habitabilityFor, isReinspectDayAhead } from './damage-rule';
import { areaField, propertyNumberField } from './property.schema';
import { arabicOrLatinName, businessDay, internationalPhone, normalizeDigits, uuid } from './primitives';
import {
  FEE_EXEMPTION_DECISION_REF_MAX,
  FEE_EXEMPTION_LIFT_REASON_MIN,
  FEE_EXEMPTION_TEXT_MAX,
} from './fee-exemption.schema';
import { unitLevelsField } from './unit-levels';
import type { OwnerBillingFallback } from './owner-share';

/**
 * "Not in the future", judged when the date arrives rather than when this
 * module loaded.
 *
 * Six fields here used `.max(new Date(Date.now() + 60_000), …)`. That argument
 * is evaluated once, while the schema object is being built — so the ceiling
 * froze at the moment the process started, and a server up since yesterday
 * refused today's visit, vacancy and damage dates with «… في المستقبل» on a
 * date the officer could see was today. It got worse the longer the API stayed
 * up, which is the opposite of how anyone looks for a bug.
 *
 * `.refine` runs per parse, so the ceiling moves with the clock. The minute of
 * slack absorbs a phone whose clock runs a little fast; it is not a window for
 * post-dating, which the messages still refuse.
 */
const notAfterNow = (value: Date): boolean => value.getTime() <= Date.now() + 60_000;

/**
 * The building census, as it crosses the wire.
 *
 * The same shapes validate the request server-side and drive the editor's
 * inline errors client-side — the convention `zone.schema.ts` set — so a
 * building the form accepts is a building the API accepts, and the two cannot
 * drift into disagreeing about what is valid.
 *
 * The rule these all share, and the reason none of them accepts a `code`: the
 * UUID is the identity and the code is derived (D9). A client that could send
 * a code could send one that contradicts the parcel it names.
 */

/** رقم العقار the structure stands on — the same field the citizen form uses. */
const parcelNumber = propertyNumberField;

/**
 * What residents call it — «بناية النور». Optional everywhere.
 *
 * A building is findable by its code without one, and demanding a name from an
 * officer standing in front of an unnamed block produces «بناية» typed twenty
 * times, which is worse than the empty column it replaced.
 */
const buildingName = z.string().trim().min(1, 'اسم المبنى قصير جداً').max(120, 'اسم المبنى طويل جداً');

/**
 * What is actually painted on the building or the door.
 *
 * Free text and deliberately unvalidated against our own format: the whole
 * point of the field is that it records what somebody else wrote. A rule that
 * forced it to look like our code would defeat it.
 */
const postedNumber = z.string().trim().min(1).max(40, 'الرقم المكتوب طويل جداً');

const notes = z.string().trim().max(1000, 'الملاحظات طويلة جداً');

/**
 * «هل الوحدة مفروزة على عقار؟» — has this structure been legally partitioned.
 *
 * فرز is the cadastral act that splits one عقار into separately titled units,
 * and it is the fact that decides whether a flat in this building can hold a
 * deed of its own or only a share of the whole. The census had no column for
 * it, so the answer lived in whatever an officer typed into «ملاحظات» — where
 * nothing could count it, filter on it, or put it on a notice.
 *
 * **Three states, not two.** `true` مفروزة, `false` غير مفروزة, and `null` —
 * nobody asked, or the officer could not find out. A boolean defaulting to
 * `false` would make «we did not check» indistinguishable from «we checked and
 * it is not», and only one of those is a finding. The same rule
 * `unitStatusField` follows, for the same reason.
 *
 * The building wizard's control is a single «مفروزة» checkbox, so it sends
 * `true` or nothing at all: a tick is an officer asserting a فرز, an untouched
 * box is silence. `false` stays accepted here because the distinction is real
 * and a later form may want to record it — «we read the صحيفة and there is no
 * فرز» is a finding, and not the same as never having looked.
 */
const isPartitioned = z.boolean();

/**
 * أرقام الأقسام — the numbered units a فرز produced.
 *
 * The half of a فرز anybody actually needs. «This building is مفروزة» does not
 * answer «which قسم is flat 4?», and a transfer, a deed search and a resident at
 * the counter are all asking the second question — so a flag without the
 * numbers sends them to the survey office anyway, which is the trip the census
 * exists to save.
 *
 * Free text, for the reason `parcelNumber` is: these are the cadastre's own
 * identifiers, and imposing our format on them would only make the field refuse
 * what is written on the deed.
 *
 * Meaningful only alongside `isPartitioned: true`. That pairing is enforced in
 * `BuildingsService` rather than by a refinement here, because a PATCH may
 * legitimately carry the numbers without restating the flag — the rule needs
 * the stored row to resolve, and a schema cannot see it.
 */
const partitionNumbers = z
  .array(
    z
      .string(typeError({ required: 'رقم القسم مطلوب' }))
      .trim()
      .min(1, 'رقم القسم مطلوب')
      .max(40, 'رقم القسم طويل جداً'),
  )
  .max(200, 'عدد الأقسام كبير جداً')
  .transform((values) => [...new Set(values.map((value) => value.trim()))]);

/**
 * «إن كانت الوحدة مشتركة على أكثر من عقار» — the other عقارات it stands on.
 *
 * A building that straddles two or three cadastral parcels is ordinary here,
 * and `parcelNumber` can only name one of them: it is the parcel the code is
 * derived from (D9) and the one the suffix was allocated against, so it cannot
 * become a list without changing what a building code means. These are the
 * *additional* parcels, recorded beside it.
 *
 * Deliberately not a link to the cadastre table. `Building.parcelNumber` is
 * itself a bare string for a reason `Zone.parcelNumbers` states — `cadastre:import`
 * rebuilds the parcel table wholesale, and a survey correction must not cascade
 * a municipality's buildings away — and a second parcel reference cannot be
 * held to a stricter rule than the first.
 *
 * Duplicates are collapsed rather than refused, exactly as `parcelNumbersField`
 * does on a zone: the officer adding a row twice expressed the right intent.
 */
const sharedParcelNumbers = z
  .array(parcelNumber)
  .max(20, 'عدد العقارات المشتركة كبير جداً')
  .transform((values) => [...new Set(values.map((value) => value.trim()))]);

/**
 * A pin, or nothing. Never half of one.
 *
 * Latitude and longitude are checked together rather than as two independent
 * optional numbers, because one without the other is not a partial location —
 * it is a point on the null meridian or the equator, silently plotted in the
 * Gulf of Guinea. See `coordinatePair` below.
 */
const latitude = z.coerce
  .number(typeError({ invalid: 'الإحداثي غير صالح' }))
  .min(-90, 'خط العرض غير صالح')
  .max(90, 'خط العرض غير صالح');

const longitude = z.coerce
  .number(typeError({ invalid: 'الإحداثي غير صالح' }))
  .min(-180, 'خط الطول غير صالح')
  .max(180, 'خط الطول غير صالح');

/** Rejects a half-supplied pin on whatever object carries the pair. */
function coordinatePair<T extends { latitude?: number | null; longitude?: number | null }>(
  value: T,
  ctx: z.RefinementCtx,
): void {
  const hasLat = value.latitude !== undefined && value.latitude !== null;
  const hasLng = value.longitude !== undefined && value.longitude !== null;
  if (hasLat === hasLng) return;

  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    path: [hasLat ? 'longitude' : 'latitude'],
    message: 'الموقع يحتاج خط الطول وخط العرض معاً',
  });
}

/**
 * How many floors a structure may claim.
 *
 * The ceiling is not architectural modesty — it is the range `parseFloorLabel`
 * accepts, so a building cannot be created with more floors than a unit on it
 * could ever be filed against.
 */
const floorsCount = z.coerce
  .number(typeError({ invalid: 'عدد الطوابق يجب أن يكون رقماً' }))
  .int('عدد الطوابق يجب أن يكون رقماً صحيحاً')
  .min(1, 'المبنى له طابق واحد على الأقل')
  .max(100, 'عدد الطوابق كبير جداً');

/**
 * How far below the pavement a structure goes, as a depth: 2 means B1 and B2.
 *
 * A magnitude rather than the lowest floor (−2), because the two encode the
 * same fact and only one of them can be written down wrong — a "lowest floor"
 * field invites a positive number, and its `0` is ambiguous between "no
 * basement" and "the ground floor is the lowest", which coincide only by
 * accident.
 *
 * The ceiling is `floorField`'s own floor, so a declared depth can never name
 * a basement no unit could be filed against.
 */
const basementsCount = z.coerce
  .number(typeError({ invalid: 'عدد الطوابق تحت الأرض يجب أن يكون رقماً' }))
  .int('عدد الطوابق تحت الأرض يجب أن يكون رقماً صحيحاً')
  .min(0, 'عدد الطوابق تحت الأرض لا يمكن أن يكون سالباً')
  .max(10, 'عدد الطوابق تحت الأرض كبير جداً');

/**
 * A signed floor: basement negative, ground 0. Matches `Unit.floor` and the
 * range `parseFloorLabel` clamps to, so the two cannot disagree about what a
 * storable floor is.
 */
const floorField = z.coerce
  .number(typeError({ invalid: 'الطابق يجب أن يكون رقماً' }))
  .int('الطابق يجب أن يكون رقماً صحيحاً')
  .min(-10, 'الطابق خارج النطاق المقبول')
  .max(100, 'الطابق خارج النطاق المقبول');

/**
 * «هذا المنزل يصبح مبنى» — the answer an officer gives when a house that is on
 * somebody's file as a «منزل» gets a second unit (decision D28, 2026-10-17).
 *
 * A «منزل» card names no unit: it claims the one unit of a one-unit structure,
 * and every reader infers that from the unit count. A second unit silently
 * breaks it — the next save of the file closes the household's occupancy, and
 * recording them on the new unit opens a second card beside the first. Five
 * production files went that way before this question existed.
 *
 *  - `EXTRA_LEVEL` — the new floor is another level of the same home. No unit
 *    is created: the house's unit rises a level (`Unit.levels`), so a flat
 *    becomes a «دوبلكس» and a house gains a full roof.
 *  - `SEPARATE_UNIT` — it is another unit. It is created, and every «منزل» card
 *    on the structure becomes a «مبنى» card naming the house's unit, in the
 *    same transaction, so nothing has to infer it again.
 *
 * Asked by the server (`HOUSE_GROWTH_UNANSWERED`), never assumed.
 */
const HOUSE_GROWTH = ['EXTRA_LEVEL', 'SEPARATE_UNIT'] as const;
const houseGrowthSchema = z.enum(HOUSE_GROWTH);
export type HouseGrowth = z.infer<typeof houseGrowthSchema>;

/**
 * A single unit, created or corrected by hand from the matrix.
 *
 * `floor` and `sequence` are the durable pair and `unitCode` is derived from
 * them, so the code is never accepted from a client — see D9 and
 * `formatUnitCode`.
 */
export const upsertUnitSchema = z.object({
  floor: floorField,
  /**
   * Optional on create: the service allocates the next free position on the
   * floor, which is what stops two officers filling the same matrix from
   * colliding on the unique `(buildingId, floor, sequence)`.
   */
  sequence: z.coerce
    .number(typeError({ invalid: 'الترتيب يجب أن يكون رقماً' }))
    .int('الترتيب يجب أن يكون رقماً صحيحاً')
    .min(1, 'الترتيب يبدأ من 1')
    .max(99, 'الترتيب كبير جداً')
    .optional(),
  /**
   * 1-based, inclusive column span on the grid this unit was painted on — see
   * `Unit.startCol`/`endCol`. Sent together by the only real writer
   * (`flattenGridUnits`, which always has `endCol >= startCol` by
   * construction); not refined against each other here since a lone field is
   * a harmless edge case rather than one worth hard-blocking.
   */
  startCol: z.coerce
    .number(typeError({ invalid: 'العمود يجب أن يكون رقماً' }))
    .int('العمود يجب أن يكون رقماً صحيحاً')
    .min(1)
    .max(20)
    .optional(),
  endCol: z.coerce
    .number(typeError({ invalid: 'العمود يجب أن يكون رقماً' }))
    .int('العمود يجب أن يكون رقماً صحيحاً')
    .min(1)
    .max(20)
    .optional(),
  unitType: unitTypeSchema,
  /**
   * «نوع الوحدة» (0109): the municipality's type, system or custom. With one,
   * the server takes `unitType` from the type's base and ignores the value
   * beside it; without one, `unitType` is all there is — an older client or a
   * queued offline save — and the unit is filed under that base's system type.
   * An inactive type is refused on a new unit and kept on an old one.
   */
  unitTypeId: uuid.optional(),
  postedNumber: postedNumber.optional(),
  side: z.string().trim().max(60).optional(),
  unitArea: areaField.optional(),
  unitStatus: unitStatusSchema.optional(),
  surveyStatus: surveyStatusSchema.optional(),
  notes: notes.optional(),
  /**
   * «نعم، هذه وحدة مختلفة» — the unit-level twin of
   * `createBuildingSchema.acknowledgedDuplicates`, and it was missing.
   *
   * `addUnit` allocates the next free position on the floor, so a second محل on
   * a ground floor that already has one is *always* created and the unique
   * `(buildingId, floor, sequence)` can never fire — it is satisfied by
   * construction. The only shape the constraint catches is an explicitly
   * supplied `sequence`, which this control never sends.
   *
   * That is the same hole D18 closed one level up: two officers, or one officer
   * on two visits, record the same physical unit twice and nothing in the
   * database is in a position to notice. The remedy there is also the remedy
   * here — show them what is already on that floor and make them say this is
   * not one of them.
   *
   * Not a validation rule, a confirmation. The answer is always allowed to be
   * yes; four flats a floor is ordinary. What is not allowed is never being
   * asked, because the second محل is not ordinary and looks identical from the
   * form.
   */
  acknowledgedDuplicates: z.boolean().optional(),
  /** See `HOUSE_GROWTH`. Only read when the structure is a house on somebody's file. */
  houseGrowth: houseGrowthSchema.optional(),
});

export type UpsertUnitInput = z.infer<typeof upsertUnitSchema>;

/**
 * How many units one `create` may carry inline.
 *
 * Shared with `MAX_GENERATED_UNITS`: a registration form's inline list is
 * still a handful of flats one household holds, but the building editor's
 * unit-matrix grid also creates inline — an officer painting an N×N grid (N
 * up to 20) can produce up to 400 units in one request. The cap is sized to
 * that grid's own physical ceiling rather than to either caller alone, so it
 * never rejects a legitimate grid save.
 */
const MAX_INLINE_UNITS = 400;

export const createBuildingSchema = z
  .object({
    parcelNumber,
    name: buildingName.optional(),
    postedNumber: postedNumber.optional(),
    /**
     * Still sent, and still all an older client or a queued offline save sends:
     * without a type, the building is filed under this structure's system type.
     * With one, the server takes the structure from the type and ignores this.
     */
    structureType: structureTypeSchema,
    /** «نوع المبنى» (0106): the municipality's type, system or custom; an inactive one is refused. */
    buildingTypeId: uuid.optional(),
    /**
     * Where the structure is in its own life. Defaults to «قائم ومستعمل»
     * because that is what an officer is standing in front of nineteen times
     * out of twenty, and a required question whose answer is nearly always the
     * same is a question that gets answered wrong.
     */
    lifecycleStatus: buildingLifecycleSchema.default('IN_USE'),
    /**
     * Optional rather than defaulted, and the absence is the third answer —
     * see `isPartitioned`. A `.default(false)` here would have every building
     * ever created assert it is not partitioned, which nobody established.
     */
    isPartitioned: isPartitioned.optional(),
    /**
     * أرقام الأقسام, carried only where a فرز was actually asserted — `create`
     * drops them otherwise rather than refusing, the same way
     * `PropertyEntry.normalise` strips an out-of-branch leftover: a form whose
     * checkbox was ticked and then cleared is a correction, not a bad request.
     */
    partitionNumbers: partitionNumbers.optional(),
    /**
     * Optional and empty by default: a structure on one parcel is the
     * overwhelming majority, and `create` reads the absence as «none».
     */
    sharedParcelNumbers: sharedParcelNumbers.optional(),
    /*
      No `neighborhood`, deliberately.

      It used to be accepted here and there is no column for it: `Building` has
      never had one, and `BuildingsService.create` never read it — so a client
      that sent الحي got a 201 and a building with no الحي, which is the silent
      drop this whole change set exists to remove. الحي lives on the property
      card, where it is asked of the citizen and stored.

      If the census ever needs its own, it needs a column and a migration first.
    */
    latitude: latitude.optional(),
    longitude: longitude.optional(),
    floorsCount: floorsCount.default(1),
    /*
      Optional rather than defaulted, unlike `floorsCount` beside it: a
      building with no basement is the overwhelming majority, so omitting the
      field is the ordinary case and `create` reads the absence as zero. A
      `.default()` here would make the *parsed* type require it and force every
      internal caller — the registration form's inline creation, the offline
      queue, every fixture — to state a depth they have no opinion about.
    */
    basementsCount: basementsCount.optional(),
    notes: notes.optional(),
    /**
     * «نعم، هذه منشأة مختلفة» — the officer has seen what already stands on
     * this parcel and is asserting this is not one of them.
     *
     * The parcel is the only thing that makes two buildings *look* like one
     * record, and the suffix allocation in §4.4 solves the opposite problem: it
     * guarantees two officers surveying one block from opposite ends get
     * *different* codes, quietly, with nothing to notice. This flag is the
     * moment of noticing, and the server refuses a second structure on an
     * occupied parcel without it.
     *
     * Not a validation rule — a confirmation. The answer is always allowed to
     * be yes; what is not allowed is never being asked.
     */
    acknowledgedDuplicates: z.boolean().optional(),
    /**
     * «لماذا هي منشأة منفصلة؟» — the officer's own sentence behind the tick.
     *
     * A checkbox records that somebody pressed it; parcel 56 became three
     * records for one building because two officers pressed it 3.6 m and 4.1 m
     * from a structure already on file. A reason written in front of the
     * distance is a statement a reviewer can check against the street, and it
     * is written into the creation's audit row beside the neighbours it was
     * written about.
     *
     * Optional on the wire, never required by the server: a creation queued on
     * a phone by a build that predates the field must still land. The editor is
     * what insists on it.
     */
    duplicateReason: z
      .string()
      .trim()
      .min(4, 'يرجى ذكر سبب اعتبارها منشأة منفصلة')
      .max(300, 'السبب طويل جداً')
      .optional(),
    /**
     * «تعذّر تثبيت المدخل» — why a building is being created with no pin.
     *
     * A pin is what lets the duplicate prompt say how far away the structure
     * already on the parcel stands; without one it can only list codes. The
     * editor asks for this sentence instead of a silent blank. Optional on the
     * wire (queued creations, the registration card's deliberately pin-less
     * structure, D19) and written only into the creation's audit row.
     */
    noPinReason: z
      .string()
      .trim()
      .min(4, 'يرجى ذكر سبب عدم تثبيت المدخل')
      .max(300, 'السبب طويل جداً')
      .optional(),
    /**
     * The suffix the phone showed while offline, if it showed one.
     *
     * Never trusted — the server re-allocates under a lock and returns the
     * authoritative code (§4.4). It is carried so the response can tell the
     * client whether the code it has been quoting changed, which is the one
     * thing an officer needs to know before they quote it again.
     */
    provisionalSuffix: z.string().trim().max(4).optional(),
    /**
     * The browser's own name for this creation, exactly as a registration
     * carries one. It is what makes an offline retry safe to repeat: a building
     * created on a phone with no signal is re-sent, recognised, and answered
     * with the row it already made rather than a second building on the parcel.
     */
    clientSubmissionId: uuid.optional(),
    /**
     * The matrix, created in the same request as the shell.
     *
     * For the registration form, which creates a structure the officer is
     * standing in front of and must attach a household to it in the same save.
     * A shell on its own would be worse than nothing there: `CensusSyncService`
     * claims a unit only when the card line carries a `unitId`, so a building
     * with no units links the card and records no occupancy — and
     * `heldThroughOccupancy` then bills that household for nothing at all.
     *
     * One request rather than a `POST` per unit, for two reasons:
     *
     * - **Replay safety comes free.** `clientSubmissionId` is the building's
     *   primary key, so a re-delivered creation is recognised and the whole
     *   request — units included — is answered with what it already made. A
     *   separate units call carries no idempotency key and would allocate a
     *   fresh `sequence` on every retry.
     * - **Offline has no other path.** The queue has one store for buildings
     *   and none for units, so a fatter payload is the only shape that survives
     *   an airplane-mode create.
     *
     * `sequence` stays optional and server-allocated, exactly as it is on the
     * matrix's own form — that is what keeps two officers filling one building
     * off the same `(buildingId, floor, sequence)`.
     */
    units: z
      .array(
        /*
          `acknowledgedDuplicates` is omitted rather than ignored. It answers
          "is this a second unit on a floor that already has one like it", and
          this building did not exist a statement ago — there is nothing on any
          of its floors to be a duplicate of, which is the same reason `create`
          takes no advisory lock for these sequences.
        */
        upsertUnitSchema.omit({ acknowledgedDuplicates: true, houseGrowth: true }).extend({
          /** «عدد طوابق المسكن» (FX-10): absent means one level. Dwellings only, as on `PATCH units/:id`. */
          levels: unitLevelsField.optional(),
          /**
           * The browser's own id for this unit, for the same reason the
           * building has one: a phone with no signal has to be able to put a
           * `unitId` on the card *before* the row exists, and the id it minted
           * is the id the row will have.
           */
          id: uuid.optional(),
        }),
      )
      .max(
        MAX_INLINE_UNITS,
        `لا يمكن إنشاء أكثر من ${MAX_INLINE_UNITS} وحدة في طلب واحد`,
      )
      .optional(),
  })
  .superRefine(coordinatePair);

export type CreateBuildingInput = z.infer<typeof createBuildingSchema>;

/**
 * Everything optional, but at least one field present — a PATCH carrying
 * nothing is a caller bug, and returning the unchanged building would hide it.
 * The same rule `updateCaseSchema` applies.
 *
 * `parcelNumber` is absent on purpose. The suffix was allocated against the
 * parcel and the code is derived from it, so a different parcel means a new
 * suffix, a new code, a retired old one and every citizen card that mirrors
 * the parcel following it — not a field in a PATCH. That is
 * `correctBuildingParcelSchema`, «تصحيح رقم العقار».
 */
const updateBuildingFields = z
  .object({
    name: buildingName.nullable().optional(),
    postedNumber: postedNumber.nullable().optional(),
    structureType: structureTypeSchema.optional(),
    /** «نوع المبنى» (0106): decides `structureType`; one switched off is kept only if the building has it already. */
    buildingTypeId: uuid.optional(),
    lifecycleStatus: buildingLifecycleSchema.optional(),
    latitude: latitude.nullable().optional(),
    longitude: longitude.nullable().optional(),
    floorsCount: floorsCount.optional(),
    basementsCount: basementsCount.optional(),
    /**
     * Nullable as well as optional, unlike most of this shape: «غير محدد» is a
     * real answer here and an officer has to be able to go back to it after
     * ticking «نعم» by mistake. Absent means "leave it as it is"; `null` means
     * "unset it".
     */
    isPartitioned: isPartitioned.nullable().optional(),
    partitionNumbers: partitionNumbers.optional(),
    sharedParcelNumbers: sharedParcelNumbers.optional(),
    notes: notes.nullable().optional(),
    /**
     * The building's `updatedAt` as the editor loaded it. A save whose value no
     * longer matches is refused with who changed it, instead of replacing their
     * work with an older screen. Absent means "do not check" — older clients.
     * Not a change in itself, so it does not count toward "something to save".
     */
    expectedUpdatedAt: z.string().datetime().optional(),
  });

export const updateBuildingSchema = updateBuildingFields.superRefine((value, ctx) => {
  const { expectedUpdatedAt: _version, ...fields } = value;
  if (!Object.values(fields).some((v) => v !== undefined)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'لا يوجد أي تغيير لحفظه' });
  }
  coordinatePair(value, ctx);
});

export type UpdateBuildingInput = z.infer<typeof updateBuildingSchema>;

/**
 * «تصحيح رقم العقار» — the building was filed under the wrong parcel.
 *
 * Not a move: the structure is where it always was, the number was wrong. So
 * the building keeps its id, units, occupants and history, and gets the
 * suffix and code the right parcel gives it. The old code is retired — still
 * found by search, never given to another building — and the citizen cards
 * and cases that copy the building's parcel follow it.
 *
 * `reason` is required: anyone who can edit a building may correct it, and the
 * reason is what the audit trail and the retired code keep.
 * `acknowledgedDuplicates` is the same answer creation asks for when the right
 * parcel already carries a structure. `keepOldAsShared` is for a building that
 * really stands on both parcels and was only filed under the less fitting one:
 * the old parcel stays on it as a shared parcel, and cards naming it are left
 * as they are.
 */
export const correctBuildingParcelSchema = z.object({
  parcelNumber,
  reason: z
    .string(typeError({ required: 'اكتب سبب التصحيح' }))
    .trim()
    .min(3, 'اكتب سبب التصحيح')
    .max(500, 'السبب طويل جداً'),
  acknowledgedDuplicates: z.boolean().optional(),
  keepOldAsShared: z.boolean().optional(),
  /** As `updateBuildingSchema.expectedUpdatedAt`: refused if someone saved since. */
  expectedUpdatedAt: z.string().datetime().optional(),
});

export type CorrectBuildingParcelInput = z.infer<typeof correctBuildingParcelSchema>;

/**
 * How to fill a building's unit matrix.
 *
 * Two shapes, because officers arrive with two different amounts of knowledge
 * and forcing either into the other's form is how a matrix gets filled with
 * fiction:
 *
 *  - `uniform` — "six floors, four flats each". What someone standing outside
 *    a residential block can tell you, and the overwhelmingly common case.
 *  - `explicit` — a row per floor. What someone who has walked the stairwell
 *    knows, where the ground floor is two shops and the fourth is one penthouse.
 *
 * Both produce units at `NOT_SURVEYED`, which is the entire point: generating
 * the matrix is asserting that the flats exist, not that anyone has been in
 * them.
 */
const uniformBlueprint = z.object({
  kind: z.literal('uniform'),
  /** Lowest floor to generate — negative for basements. */
  fromFloor: floorField.default(0),
  toFloor: floorField,
  unitsPerFloor: z.coerce
    .number(typeError({ invalid: 'عدد الوحدات يجب أن يكون رقماً' }))
    .int('عدد الوحدات يجب أن يكون رقماً صحيحاً')
    .min(1, 'وحدة واحدة على الأقل في كل طابق')
    .max(20, 'عدد الوحدات في الطابق كبير جداً'),
  unitType: unitTypeSchema,
  /** See `upsertUnitSchema.unitTypeId`. */
  unitTypeId: uuid.optional(),
  /** See `HOUSE_GROWTH`. A blueprint only ever creates units, so only `SEPARATE_UNIT` is accepted. */
  houseGrowth: houseGrowthSchema.optional(),
});

const explicitBlueprint = z.object({
  kind: z.literal('explicit'),
  /** See `uniformBlueprint.houseGrowth`. */
  houseGrowth: houseGrowthSchema.optional(),
  floors: z
    .array(
      z.object({
        floor: floorField,
        unitCount: z.coerce
          .number(typeError({ invalid: 'عدد الوحدات يجب أن يكون رقماً' }))
          .int('عدد الوحدات يجب أن يكون رقماً صحيحاً')
          .min(1, 'وحدة واحدة على الأقل في كل طابق')
          .max(20, 'عدد الوحدات في الطابق كبير جداً'),
        unitType: unitTypeSchema,
        /** See `upsertUnitSchema.unitTypeId`. */
        unitTypeId: uuid.optional(),
      }),
    )
    .min(1, 'يجب تحديد طابق واحد على الأقل')
    .max(60, 'عدد الطوابق كبير جداً')
    .superRefine((floors, ctx) => {
      // A floor listed twice is an editing slip, and silently merging the two
      // rows would generate a different matrix from the one on screen.
      const seen = new Set<number>();
      floors.forEach((entry, index) => {
        if (seen.has(entry.floor)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [index, 'floor'],
            message: 'هذا الطابق مذكور أكثر من مرة',
          });
        }
        seen.add(entry.floor);
      });
    }),
});

export const unitBlueprintSchema = z
  .discriminatedUnion('kind', [uniformBlueprint, explicitBlueprint], {
    error: 'طريقة توليد الوحدات غير صالحة',
  })
  .superRefine((blueprint, ctx) => {
    if (blueprint.kind !== 'uniform') return;
    if (blueprint.toFloor < blueprint.fromFloor) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['toFloor'],
        message: 'الطابق الأعلى يجب ألا يكون أدنى من الطابق الأول',
      });
    }
  });

export type UnitBlueprint = z.infer<typeof unitBlueprintSchema>;

export const updateUnitSchema = upsertUnitSchema
  /*
    Correcting a unit cannot create one, so there is no duplicate to
    acknowledge. Omitted rather than left to be ignored: `.partial()` below
    counts any present key as a change, so a PATCH carrying nothing but this
    flag would pass the "at least one field" guard and then save nothing.
  */
  .omit({ acknowledgedDuplicates: true, houseGrowth: true })
  .extend({
    /**
     * «عدد طوابق المسكن» — how many levels this one home spans, upward from its
     * floor (`Unit.levels`, 0095): 2 is a «دوبلكس». Dwellings only; the server
     * refuses it on any other type and when the floors above are drawn on.
     */
    levels: unitLevelsField,
    /**
     * «مسكن موسمي» — the facts a council needs to decide how a seasonal home is
     * billed, recorded rather than decided here (see `UNIT_STATUS.SEASONAL`).
     *
     * `presenceMonths` are the months the owners are usually present, 1–12.
     * `ownerLastStayAt` is when they were last here. `vacancyDeclaredAt` is the
     * date a تصريح بالشغور was filed, which is what lets the months without them
     * be treated as vacant. The two dates take `null` to clear a value typed in
     * error; neither may be in the future.
     */
    presenceMonths: z
      .array(z.coerce.number().int().min(1, 'شهر غير صالح').max(12, 'شهر غير صالح'))
      .max(12)
      .transform((months) => [...new Set(months)].sort((a, b) => a - b)),
    ownerLastStayAt: z.coerce
      .date(typeError({ invalid: 'تاريخ آخر إقامة غير صالح' }))
      .refine(notAfterNow, 'تاريخ آخر إقامة في المستقبل')
      .nullable(),
    vacancyDeclaredAt: z.coerce
      .date(typeError({ invalid: 'تاريخ تصريح الشغور غير صالح' }))
      .refine(notAfterNow, 'تاريخ تصريح الشغور في المستقبل')
      .nullable(),
  })
  .partial()
  .superRefine((value, ctx) => {
    if (Object.values(value).some((v) => v !== undefined)) return;
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'لا يوجد أي تغيير لحفظه' });
  });

export type UpdateUnitInput = z.infer<typeof updateUnitSchema>;

/** A unit's place on the grid — all a matrix save moves. */
const matrixCell = upsertUnitSchema
  .pick({
    floor: true,
    startCol: true,
    endCol: true,
    unitType: true,
    unitTypeId: true,
  })
  .extend({
    /**
     * «عدد طوابق المسكن» (D-6, FX-10): how many levels this home spans upward from its floor. Absent means one on an added
     * unit and unchanged on an updated one; the same rules as `PATCH units/:id`, applied by the same code.
     */
    levels: unitLevelsField.optional(),
  });

/**
 * A whole building edit in one request: the shell and the difference between
 * the matrix that was loaded and the one on the grid.
 *
 * It used to be one PATCH for the building and one request per unit, so a save
 * could half-succeed — «حُفظ المبنى، لكن رُفض…» — leaving a building nobody
 * had intended. `UnitsService.saveMatrix` runs it all in one transaction:
 * the first refusal names its unit and nothing is written. `dryRun` does the
 * same and rolls back, so the editor can show what a save would do, or why it
 * would be refused, before anyone presses it.
 */
export const saveBuildingMatrixSchema = z
  .object({
    building: updateBuildingFields.omit({ expectedUpdatedAt: true }),
    remove: z.array(uuid).max(200).default([]),
    update: z
      .array(matrixCell.extend({ id: uuid }))
      .max(200)
      .default([]),
    add: z.array(matrixCell).max(200).default([]),
    /** See `HOUSE_GROWTH`; forwarded to every unit this save adds. */
    houseGrowth: houseGrowthSchema.optional(),
    expectedUpdatedAt: z.string().datetime().optional(),
    dryRun: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    coordinatePair(value.building, ctx);
    const touched = [...value.remove, ...value.update.map((row) => row.id)];
    if (new Set(touched).size !== touched.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'الوحدة نفسها مذكورة مرتين في الحفظ' });
    }
  });

export type SaveBuildingMatrixInput = z.infer<typeof saveBuildingMatrixSchema>;

/**
 * One observation of a structure's condition, appended to the log.
 *
 * `assessedAt` is accepted because a damage assessment is routinely entered
 * days after the visit — from a paper form, or from a phone that was offline in
 * a district with no signal — and back-dating it is the difference between a
 * history that reconstructs what happened and one that records when somebody
 * did their paperwork. It cannot be in the future, which is the one direction
 * that would be a typo rather than a fact.
 */
export const createDamageAssessmentSchema = z
  .object({
    buildingId: uuid.optional(),
    unitId: uuid.optional(),
    level: damageLevelSchema,
    source: damageSourceSchema.default('FIELD_VISIT'),
    observations: z.string().trim().max(2000, 'الوصف طويل جداً').optional(),
    assessedAt: z.coerce
      .date(typeError({ invalid: 'تاريخ الكشف غير صالح' }))
      .refine(notAfterNow, 'تاريخ الكشف في المستقبل')
      .optional(),
    /**
     * «صالحة للسكن؟» — the second axis, beside the structural level (0071).
     *
     * Optional on the wire because the level often decides it (see
     * `habitabilityFor`): absent on a collapse or an evacuation it reads
     * «غير صالحة», absent on no or minor damage «صالحة». Restricted use is the
     * one level where either is ordinary, so it must be stated there.
     */
    habitable: z.boolean(typeError({ invalid: 'جواب «صالحة للسكن» غير صالح' })).optional(),
    /**
     * «موعد إعادة الكشف» — when a target read «غير صالحة للسكن» is to be
     * visited again, once it is repaired. Only on such a reading: it is the
     * one that expects a second visit. A planned day — today or later on the
     * municipality's calendar.
     */
    reinspectAt: z.coerce.date(typeError({ invalid: 'موعد إعادة الكشف غير صالح' })).optional(),
    /**
     * One id per press (0117, SUBMIT-08): a retry after a lost answer is
     * answered with the reading the first press recorded (`replayed`) instead
     * of appending a second one to a history that is never pruned. The key sent
     * with any other reading is refused (`DAMAGE_REQUEST_KEY_REUSED`). Optional
     * while the forms do not send it.
     */
    clientRequestId: uuid.optional(),
  })
  /*
    The level's own answer fills an absent one, on the server as on the form, so
    an API client that leaves it out records what the inspector's screen would
    have shown — never a blank that reads as "nobody asked".
  */
  .transform((value): typeof value => {
    const prefill = habitabilityFor(value.level);
    return { ...value, habitable: value.habitable ?? prefill.value ?? undefined };
  })
  .superRefine((value, ctx) => {
    const prefill = habitabilityFor(value.level);
    if (prefill.locked && value.habitable !== prefill.value) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['habitable'],
        message: 'المبنى المنهار أو الواجب إخلاؤه لا يكون صالحاً للسكن',
      });
    }
    if (prefill.required && value.habitable === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['habitable'],
        message: 'حدِّد هل هي صالحة للسكن',
      });
    }
    if (value.reinspectAt) {
      if (value.habitable !== false) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['reinspectAt'],
          message: 'موعد إعادة الكشف يُحدَّد لما هو غير صالح للسكن فقط',
        });
      }
      if (!isReinspectDayAhead(value.reinspectAt)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['reinspectAt'],
          message: 'موعد إعادة الكشف في الماضي',
        });
      }
    }
    /*
      Exactly one target, mirroring the CHECK constraint in migration 0030.

      Neither is an observation of nothing. Both would have the building's
      rollup and the unit's own reading counting the same visit twice, which
      quietly inflates a damage figure that aid allocation turns on.
    */
    if (Boolean(value.buildingId) === Boolean(value.unitId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['buildingId'],
        message: 'يجب تحديد مبنى واحد أو وحدة واحدة، لا كليهما',
      });
    }
  });

export type CreateDamageAssessmentInput = z.infer<typeof createDamageAssessmentSchema>;

/** أسهم out of 2400 — an owner's part of the deed, as the register records it. */
export const ownerSharesValue = z.coerce
  .number(typeError({ invalid: 'عدد الأسهم يجب أن يكون رقماً' }))
  .int('يجب أن يكون رقماً صحيحاً')
  .min(1, 'يجب أن يكون سهماً واحداً على الأقل')
  .max(2400, 'الحد الأقصى 2400 سهم');

/**
 * Who is in a unit, recorded straight onto the matrix.
 *
 * No `registrationId`: an occupancy created here is by definition one that
 * precedes the citizen's full file — an officer walking a stairwell recording
 * that flat 3 is rented and who owns it. The link is set by the registration
 * path when a file does exist, and the column stays null here rather than
 * inviting a client to assert a registration it does not own.
 *
 * The server still *backs* the spell onto that citizen's file if they have
 * one — see `OccupancyWritesService.claimOnFile`, the mirror of the release
 * `endOccupancy` already performs. Recording an occupant and having their own
 * card go on saying nothing about the flat is the asymmetry that produced the
 * «غير مرتبط بملفه» warning on the commonest correct action in the census.
 */
export const upsertOccupancySchema = z
  .object({
    unitId: uuid,
    citizenId: uuid,
    role: occupancyRoleSchema,
    /** أسهم out of 2400 — owners only; see the refinement below. */
    shares: ownerSharesValue.optional(),
    /**
     * حالة الوحدة, stated rather than inferred — and asked of an owner only.
     *
     * `unitStatusForRole` already settles the non-owner cases: a مستأجر makes
     * the flat «مؤجرة» and a شاغل بتسامح makes it «مشغولة بتسامح», because
     * those people *are* the شاغل of what they are being recorded in. An owner
     * is the one capacity that says nothing on its own — the deed is not a
     * statement of residence (D2) — so «تسجيل مالك» left the flat unanswered,
     * and `bearsFee` reads an unanswered flat as one to charge the owner the
     * occupancy fee for. An owner who lives there, an owner who lets it, an
     * owner whose son is in it and an owner of an empty shell are four
     * different bills, and this form could state none of them.
     *
     * Offering it to a non-owner would invite a contradiction the register
     * cannot resolve — a مستأجر on a «شاغرة» flat — so the refinement below
     * refuses it there rather than quietly preferring one of the two answers.
     */
    unitStatus: unitStatusSchema.optional(),
    /**
     * «نعم، الوحدة لم تعد شاغرة» — the answer to a question the server asks.
     *
     * Recording somebody *in* a unit the municipality has confirmed *empty* is
     * two statements that cannot both stand. The server refuses the pair
     * unless this is set, and with it set lifts the vacancy as
     * `NO_LONGER_VACANT` in the same breath — so the flat is never left saying
     * «شاغرة» with a tenant listed underneath, which is the contradiction that
     * used to exempt the owner from a fee while billing the tenant for it.
     *
     * Only a claim that contradicts vacancy needs it: an owner recorded on an
     * empty flat is ordinary (a deed is not residence, D2) and asks nothing.
     */
    endsVacancy: z.boolean().optional(),
    /**
     * مساحة الوحدة, asked here because this is where the gap was discovered.
     *
     * The area belongs to the `Unit`, not to this spell, and that is exactly why
     * it is accepted on this request: linking a citizen to a flat is the first
     * moment anybody has *been in it*, and until now the form had nowhere to put
     * the tape measure's answer. `generateUnits` and the grid painter both
     * create flats with `unitArea` null — they assert the flat exists, not that
     * anyone has measured it — so a matrix filled from the street is a matrix
     * of unmeasured units.
     *
     * The consequence ran downhill. `claimOnFile` mints the citizen's property
     * card from the canonical unit, so the card inherited the null; billing
     * refuses to price a PER_AREA notice against a unit with no area
     * (`assessCitizen`), and the edit form rendered the absence as «0» until the
     * read paths were null-guarded. One missing question, three symptoms.
     *
     * Written onto the `Unit` and never onto the occupancy: the flat has one
     * area whoever is standing in it, and storing it per spell would let two
     * officers record two different sizes for one room. `recordOccupancy` fills
     * it only where the census has no answer — a measured flat is not
     * overwritten from this form, because correcting a surveyed area is the
     * unit editor's job and doing it here would be a side effect of recording a
     * tenant.
     */
    unitArea: areaField.optional(),
    /**
     * «لم تُقَس المساحة» — said out loud, with why, when the census has no area
     * and none was given.
     *
     * An empty box used to be the only way to say it, and it read exactly like
     * a question nobody asked: on 2026-09-16, 52 of 65 new units had no area and
     * one record in 43 said why. Written into the occupancy's audit row, never
     * onto the unit, so it never passes for a measurement.
     */
    unitAreaMissingReason: z
      .string()
      .trim()
      .min(4, 'يرجى ذكر سبب عدم تسجيل المساحة')
      .max(300, 'السبب طويل جداً')
      .optional(),
    /**
     * «لم يُعرف من يشغلها» — an owner recorded without «ومن يشغلها؟», and why.
     *
     * The question is left unanswered rather than guessed (a guess bills), but
     * an empty select read exactly like a question nobody asked. Owners only;
     * written into the occupancy's audit row, never onto the unit.
     */
    unitStatusMissingReason: z
      .string()
      .trim()
      .min(4, 'يرجى ذكر سبب عدم تحديد من يشغل الوحدة')
      .max(300, 'السبب طويل جداً')
      .optional(),
    fromDate: z.coerce.date(typeError({ invalid: 'تاريخ البدء غير صالح' })).optional(),
    toDate: z.coerce.date(typeError({ invalid: 'تاريخ الانتهاء غير صالح' })).optional(),
    /**
     * «المالك» — who a مستأجر or شاغل بتسامح holds the flat from.
     *
     * One of the owners already recorded on this unit. The link is made in the
     * same request, and only to an owner recorded before the tenant: the unit's
     * own owner list is the evidence, so no phone match is needed. Among
     * co-owners it names the one the tenant deals with; the others stay visible
     * from the unit.
     *
     * Before this, the matrix recorded the tenant with no owner at all, and the
     * flat went onto whichever tenancy card they already had in the building —
     * so a flat rented from one owner could read as rented from another.
     */
    landlordCitizenId: uuid.optional(),
    /**
     * The owner as the tenant names them, when they are not recorded on the
     * unit. Written on the tenancy card, where the owner-link queue matches the
     * number once that person registers.
     */
    landlordName: arabicOrLatinName.optional(),
    landlordPhone: internationalPhone.optional(),
  })
  .superRefine((value, ctx) => {
    const namesLandlord =
      value.landlordCitizenId !== undefined ||
      value.landlordName !== undefined ||
      value.landlordPhone !== undefined;
    // An owner holds the flat from nobody.
    if (namesLandlord && value.role === 'OWNER') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['landlordCitizenId'],
        message: 'المالك لا يُسأل عن مالك آخر',
      });
    }
    // A registered owner is identified; typing a name beside it would be a second answer.
    if (
      value.landlordCitizenId !== undefined &&
      (value.landlordName !== undefined || value.landlordPhone !== undefined)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['landlordName'],
        message: 'اختر مالكاً مسجَّلاً أو اكتب اسم المالك، لا كليهما',
      });
    }
    if (value.landlordCitizenId !== undefined && value.landlordCitizenId === value.citizenId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['landlordCitizenId'],
        message: 'لا يمكن أن يكون الشخص مالكاً للوحدة التي يستأجرها',
      });
    }

    // Shares are a fraction of ownership. A tenant holding 400 of them is a
    // contradiction, and storing it would corrupt any later sum over a unit.
    if (value.shares !== undefined && value.role !== 'OWNER') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['shares'],
        message: 'الأسهم تُسجَّل للمالك فقط',
      });
    }

    /*
      A non-owner's حالة is their capacity, and the two cannot disagree.

      `unitStatusForRole` derives it server-side; accepting a second answer
      here would let a client record a مستأجر and declare the flat «شاغرة» in
      one request, which is not a finding but a contradiction — and one the
      register would then go on to bill against.
    */
    if (value.unitStatus !== undefined && value.role !== 'OWNER') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['unitStatus'],
        message: 'حالة الوحدة تُسأل للمالك وحده — صفة الشاغل تحددها',
      });
    }

    if (value.fromDate && value.toDate && value.toDate < value.fromDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['toDate'],
        message: 'تاريخ الانتهاء قبل تاريخ البدء',
      });
    }
  });

export type UpsertOccupancyInput = z.infer<typeof upsertOccupancySchema>;

/**
 * Ends a tenancy without deleting it — the history is the point (D2).
 *
 * `reason` is required. The action used to take no answer at all and was
 * pressed by mistake in the field; the reason is what the confirmation asks
 * for, and what tells a sale from a move from a spell that never existed.
 * `toDate` cannot be in the future: a spell ends when somebody leaves, not when
 * an officer expects them to.
 */
/**
 * What a flat is once its tenant has gone — asked in the same step that ends
 * the tenancy (migration 0046).
 *
 * It cannot be left to stand. «مؤجرة» with nobody in it charges nobody: the
 * tenant is gone, and the owner is exempt from the occupancy fee *because* the
 * flat reads «مؤجرة». So the officer says what it is now:
 *
 *  - `OWNER_OCCUPIED` — the owner lives there; they bear the occupancy fee.
 *  - `VACANT` — empty; recorded as a «تأكيد الشغور», with what it rests on,
 *    because a vacancy exempts the owner and the law is specific about it.
 *  - `RENTED_TO_OTHER` — somebody else rents it; the flat stays «مؤجرة» and a
 *    case is opened so the new tenant is registered.
 *  - `UNKNOWN` — the officer does not know; the status is cleared (so the owner
 *    is billed, the presumption the law starts from) and a case is opened for
 *    a visit.
 */
export const AFTER_TENANCY_STATUS = ['OWNER_OCCUPIED', 'VACANT', 'RENTED_TO_OTHER', 'UNKNOWN'] as const;
const afterTenancyStatusSchema = z.enum(AFTER_TENANCY_STATUS, {
  error: 'حدِّد حالة الوحدة بعد خروج الشاغل',
});
export type AfterTenancyStatus = z.infer<typeof afterTenancyStatusSchema>;

/**
 * Not in the future, checked when the request arrives — a bound computed once
 * when the module loads goes stale on a server that has been up since yesterday.
 */
const pastDate = (message: string) =>
  z.coerce.date(typeError({ invalid: message })).refine(notAfterNow, 'التاريخ في المستقبل');

const afterTenancyFields = {
  afterStatus: afterTenancyStatusSchema.optional(),
  vacancyBasis: vacancyBasisSchema.optional(),
  vacancyNotes: z.string().trim().max(1000, 'الملاحظات طويلة جداً').optional(),
};

function refineAfterTenancy(
  value: { afterStatus?: AfterTenancyStatus; vacancyBasis?: string; vacancyNotes?: string },
  ctx: z.RefinementCtx,
) {
  if (value.afterStatus === 'VACANT' && !value.vacancyBasis) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['vacancyBasis'],
      message: 'على ماذا يستند الشغور؟',
    });
  }
  // Hearsay names its source — the same rule `confirmVacancySchema` applies.
  if (
    value.afterStatus === 'VACANT' &&
    value.vacancyBasis === 'NEIGHBOUR_OR_CARETAKER' &&
    !value.vacancyNotes
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['vacancyNotes'],
      message: 'اذكر من أفاد بذلك',
    });
  }
}

export const endOccupancySchema = z
  .object({
    toDate: pastDate('تاريخ الانتهاء غير صالح').optional(),
    reason: occupancyEndReasonSchema,
    /**
     * Asked only when a مستأجر or شاغل بتسامح leaves and nobody else is still
     * recorded in the flat. The server says when it is missing.
     */
    ...afterTenancyFields,
    /** An owner's sale from the matrix: the buyer, when registered. See `endOwnershipSchema`. */
    newOwnerId: uuid.optional(),
  })
  .superRefine(refineAfterTenancy);

export type EndOccupancyInput = z.infer<typeof endOccupancySchema>;

/**
 * «إنهاء الإيجار» from the tenant's own file — the same operation the matrix
 * runs, reached from the card rather than from the flat.
 *
 * `rowIds` names exactly the card's rows the tenant gave up — a flat linked to
 * سجل المباني or a line that never was, like a shop typed on the form. A card
 * with more than one current row must name them: an absent list used to mean
 * «every row on the card», so ending one flat also ended rows the dialog had
 * never shown. `unitIds` is the older narrowing by census flat, still accepted.
 * An owner's departure is not a tenancy ending, so `OWNERSHIP_TRANSFERRED` is
 * not offered.
 */
export const endTenancySchema = z
  .object({
    reason: z.enum(['MOVED_OUT', 'RECORDED_IN_ERROR'], {
      error: 'يرجى تحديد سبب إنهاء الإيجار',
    }),
    endedAt: pastDate('تاريخ الانتهاء غير صالح').optional(),
    rowIds: z.array(uuid).min(1, 'حدِّد الوحدات التي تركها').max(60).optional(),
    unitIds: z.array(uuid).min(1, 'حدِّد الوحدات التي تركها').max(60).optional(),
    ...afterTenancyFields,
  })
  .superRefine(refineAfterTenancy);

export type EndTenancyInput = z.infer<typeof endTenancySchema>;

/**
 * «إنهاء الملكية» — an owner no longer holds a property, or never did.
 *
 * The owner's half of `endTenancySchema`, and the same shape on purpose: the
 * two dialogs ask the same questions in the same order.
 *
 *  - `OWNERSHIP_TRANSFERRED` — sold, inherited, gifted: it ended on `endedAt`.
 *    The card stays on the seller's file as history, their flats close on that
 *    day, and they stop being billed for them from then.
 *  - `RECORDED_IN_ERROR` — the ownership was never true. Closed as of now and
 *    kept only as evidence, hidden from the flat's history.
 *
 * `newOwnerId` names the buyer when they are already registered; they are
 * recorded owner of the same flats from the day of the sale. The after-status
 * fields are asked only for a flat the seller lived in and nobody else owns —
 * the server says when they are missing. `OWNER_OCCUPIED` there means «the new
 * owner lives there», so it needs `newOwnerId`.
 */
export const endOwnershipSchema = z
  .object({
    reason: z.enum(['OWNERSHIP_TRANSFERRED', 'RECORDED_IN_ERROR'], {
      error: 'حدِّد ماذا حدث للملكية',
    }),
    endedAt: pastDate('تاريخ البيع غير صالح').optional(),
    rowIds: z.array(uuid).min(1, 'حدِّد الوحدات التي انتهت ملكيتها').max(60).optional(),
    newOwnerId: uuid.optional(),
    ...afterTenancyFields,
  })
  .superRefine((value, ctx) => {
    refineAfterTenancy(value, ctx);
    if (value.newOwnerId && value.reason !== 'OWNERSHIP_TRANSFERRED') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['newOwnerId'],
        message: 'المالك الجديد يُسجَّل عند البيع أو نقل الملكية فقط',
      });
    }
    if (value.afterStatus === 'OWNER_OCCUPIED' && !value.newOwnerId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['afterStatus'],
        message: 'اختر المالك الجديد لتسجيل أنه يسكنها، أو اختر «لا أعرف»',
      });
    }
  });

export type EndOwnershipInput = z.infer<typeof endOwnershipSchema>;

/**
 * «ربط بالمالك» from the unit — names which of the flat's recorded owners a
 * tenant already on it holds it from.
 *
 * An owner recorded on the flat after the tenant is refused until
 * `confirmRecordedAfter` says the officer was told so and confirms this is who
 * the tenant rents from.
 */
export const linkOccupancyOwnerSchema = z.object({
  landlordCitizenId: uuid,
  confirmRecordedAfter: z.boolean().optional(),
});

export type LinkOccupancyOwnerInput = z.infer<typeof linkOccupancyOwnerSchema>;

/**
 * One attempt to survey a unit, logged from the matrix.
 *
 * `outcome` is a `SurveyStatus` — every state a visit can produce is already in
 * that enum, and a second vocabulary beside it is the trap D15 names. The one
 * value excluded is `NOT_SURVEYED`: it means nobody went, so a *visit* carrying
 * it is a contradiction rather than a finding.
 */
export const logVisitSchema = z.object({
  unitId: uuid,
  /*
    Two values a visit may not carry, for opposite reasons.

    `NOT_SURVEYED` means nobody went, so a visit carrying it is a contradiction.
    `VACANT_CONFIRMED` is the other end: it is a finding that stops the owner's
    occupancy fee, and this form asks for none of what that needs — what the
    vacancy rests on, and a record that can be lifted again. It had neither, so
    the same words meant two different things depending on which control an
    officer used: «تأكيد الشغور» exempted the owner and a visit with this
    outcome did not, while both painted the cell «شاغرة». It goes through
    `confirmVacancy` now, which asks.
  */
  outcome: surveyStatusSchema
    .refine((value) => value !== 'NOT_SURVEYED', {
      message: 'نتيجة الزيارة لا يمكن أن تكون «غير ممسوحة»',
    })
    .refine((value) => value !== 'VACANT_CONFIRMED', {
      message: 'لتأكيد الشغور استخدم «تأكيد الشغور» — يُسجَّل مستنده ويمكن إلغاؤه لاحقاً',
    }),
  /**
   * Back-datable from a paper form or a phone that was offline, and refused in
   * the future for the same reason `assessedAt` is: that direction is a typo,
   * never a fact.
   */
  visitedAt: z.coerce
    .date(typeError({ invalid: 'تاريخ الزيارة غير صالح' }))
    .refine(notAfterNow, 'تاريخ الزيارة في المستقبل')
    .optional(),
  notes: z.string().trim().max(1000, 'الملاحظات طويلة جداً').optional(),
  /**
   * «نعم، هذه محاولة جديدة» — the officer has seen that they already logged a
   * visit to this unit in the last twelve hours and is logging another.
   *
   * Every visit counts toward D10's escalation, and on 2026-09-15 one officer
   * logged the same closed shop twice in a day with a follow-up case each time.
   * A second knock in the evening is real and is one tap; a double submit is not.
   */
  acknowledgedRepeat: z.boolean().optional(),
  /**
   * One id per press (0117, SUBMIT-08): a retry after a lost answer is answered
   * with the visit the first press logged (`replayed`), before the repeat
   * question above is asked, so the officer is never asked whether a knock the
   * server already holds is a new one. The key sent with any other visit is
   * refused (`VISIT_REQUEST_KEY_REUSED`). Optional while the forms do not send it.
   */
  clientRequestId: uuid.optional(),
});

export type LogVisitInput = z.infer<typeof logVisitSchema>;

/**
 * «تأكيد الشغور» — recording that a unit is empty, with what says so.
 *
 * The action used to be one tap that wrote «شاغرة» and «مؤكَّدة الشغور» over
 * whatever the unit said, with nothing kept but the two new values. That is a
 * bill-changing finding — a vacant unit's owner is exempt from the occupancy
 * fee — made with no basis recorded, no way to tell it from a legacy row, and
 * no way back except typing the old status in again from memory, if anyone
 * remembered it.
 *
 * So a confirmation is now a *record*: `basis` says what it rests on,
 * `observedAt` when the flat was seen that way, and the row keeps the unit's
 * previous state so lifting it restores what was there. See `VACANCY_BASIS`.
 */
export const confirmVacancySchema = z
  .object({
    basis: vacancyBasisSchema,
    /** When the unit was found empty. Back-datable from a paper round; never future. */
    observedAt: z.coerce
      .date(typeError({ invalid: 'تاريخ المعاينة غير صالح' }))
      .refine(notAfterNow, 'تاريخ المعاينة في المستقبل')
      .optional(),
    notes: z.string().trim().max(1000, 'الملاحظات طويلة جداً').optional(),
  })
  .superRefine((value, ctx) => {
    /*
      Hearsay has to name its source.

      «قال الجيران إنها فارغة» is the weakest thing a vacancy can stand on and
      the easiest to record, so it is the one that must say who said it — that
      is what a resident disputing the exemption, or an owner disputing the
      fee, has to be able to read a year later.
    */
    if (value.basis === 'NEIGHBOUR_OR_CARETAKER' && !value.notes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['notes'],
        message: 'اذكر من أفاد بذلك',
      });
    }
  });

export type ConfirmVacancyInput = z.infer<typeof confirmVacancySchema>;

/**
 * Lifting a confirmed vacancy — available at any time, and never a delete.
 *
 * `reason` decides what the unit goes back to, which is why it is asked rather
 * than defaulted: a vacancy «سُجِّل بالخطأ» never happened and the unit returns
 * to its previous state, while one that is «لم تعد شاغرة» was true until
 * somebody moved in and the unit returns to «الإشغال غير محدد» — occupied by
 * someone the register has not recorded yet. See `VACANCY_END_REASON`.
 *
 * `endedAt` is when it stopped being empty; the service refuses a date before
 * the confirmation's own `observedAt`, which would describe a vacancy that
 * ended before it began.
 */
export const endVacancySchema = z.object({
  reason: vacancyEndReasonSchema,
  endedAt: z.coerce
    .date(typeError({ invalid: 'التاريخ غير صالح' }))
    .refine(notAfterNow, 'التاريخ في المستقبل')
    .optional(),
  notes: z.string().trim().max(1000, 'الملاحظات طويلة جداً').optional(),
});

export type EndVacancyInput = z.infer<typeof endVacancySchema>;

/**
 * «توزيع الرسم على المالكين» — the officer's choice for a flat with several
 * owners (migration 0075; the user's decision, 2026-10-07). See
 * `OWNER_BILLING_MODE` and `ownerShareOf`.
 *
 * `mode` null puts the flat back on the default — split equally — and is how
 * a choice is withdrawn. `shares` records or corrects the owners' أسهم in the
 * same save, because «حسب الأسهم» is only as good as the figures behind it and
 * the drawer asks for them beside the choice; each entry names a current owner
 * of the flat (the server refuses anyone else).
 */
export const setOwnerBillingSchema = z
  .object({
    mode: ownerBillingModeSchema.nullable(),
    responsibleOwnerId: uuid.nullable().optional(),
    shares: z
      .array(z.object({ citizenId: uuid, shares: ownerSharesValue }))
      .max(200, 'عدد المالكين كبير جداً')
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.mode === 'RESPONSIBLE_OWNER' && !value.responsibleOwnerId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['responsibleOwnerId'],
        message: 'اختر المالك الذي يدفع عن الجميع',
      });
    }
    if (value.mode !== 'RESPONSIBLE_OWNER' && value.responsibleOwnerId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['responsibleOwnerId'],
        message: 'المالك المسؤول يُحدَّد فقط مع «مالك مسؤول يدفع عن الجميع»',
      });
    }
    const seen = new Set<string>();
    for (const [index, entry] of (value.shares ?? []).entries()) {
      if (seen.has(entry.citizenId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['shares', index, 'citizenId'],
          message: 'هذا المالك مكرّر',
        });
      }
      seen.add(entry.citizenId);
    }
  });

export type SetOwnerBillingInput = z.infer<typeof setOwnerBillingSchema>;

/**
 * «معفاة من الرسوم» — granting (`reason` set) or lifting (`reason` null) a
 * unit's exemption from every fee (migration 0077), and since 0104 its period:
 * the council's decision number and an optional last day. SUPER_ADMIN only.
 *
 * - «سبب آخر» needs its reason in words (`note`).
 * - `validUntil` is the last exempt day (decision 1 of 2026-11-16); the server
 *   refuses one before today (`FEE_EXEMPTION_VALID_UNTIL_PAST`), since a day
 *   that already passed would exempt nothing.
 * - A lift needs its reason in words (`liftReason`), kept on the period.
 *
 * Saving an exempt unit again amends its open period (reason, note, number,
 * last day); a lift closes it, and the next grant opens a new one.
 */
export const setUnitFeeExemptionSchema = z
  .object({
    reason: feeExemptionReasonSchema.nullable(),
    note: z.string().trim().max(FEE_EXEMPTION_TEXT_MAX, 'السبب طويل جداً').optional(),
    decisionRef: z.string().trim().max(FEE_EXEMPTION_DECISION_REF_MAX, 'رقم القرار طويل جداً').optional(),
    validUntil: businessDay.nullable().optional(),
    liftReason: z.string().trim().max(FEE_EXEMPTION_TEXT_MAX, 'السبب طويل جداً').optional(),
  })
  .superRefine((value, ctx) => {
    if (value.reason === 'OTHER' && (value.note ?? '').length < 3) {
      ctx.addIssue({ code: 'custom', path: ['note'], message: 'اكتب سبب الإعفاء' });
    }
    if (value.reason === null && (value.liftReason ?? '').length < FEE_EXEMPTION_LIFT_REASON_MIN) {
      ctx.addIssue({ code: 'custom', path: ['liftReason'], message: 'اكتب سبب رفع الإعفاء' });
    }
  });

export type SetUnitFeeExemptionInput = z.infer<typeof setUnitFeeExemptionSchema>;

/** A flat's «توزيع الرسم على المالكين» as the drawer shows it, after a save or on demand. */
export interface OwnerBillingState {
  unitId: string;
  unitCode: string;
  /** The officer's choice; null means nobody chose and the flat is split equally. */
  mode: 'EQUAL' | 'BY_SHARES' | 'RESPONSIBLE_OWNER' | null;
  responsibleOwnerId: string | null;
  /** The method billing applies — after the default and any fallback. */
  effectiveMode: 'EQUAL' | 'BY_SHARES' | 'RESPONSIBLE_OWNER';
  /**
   * Why the chosen method is set aside and the flat split equally until someone
   * chooses again (`OwnerBillingFallback`). A save is refused when the responsible
   * owner's file does not claim the flat, so a saved state reads only
   * `RESPONSIBLE_NOT_OWNER`; billing can also read `RESPONSIBLE_NOT_BILLED` later.
   */
  fallback: OwnerBillingFallback | null;
  owners: Array<{
    citizenId: string;
    shares: number | null;
    /** This owner's part as a fraction; null when it cannot be computed (أسهم missing). */
    share: { numerator: number; denominator: number } | null;
  }>;
}

/** A page of «سجل المباني» (`buildingFilterSchema`): the default and the most one request may ask for (PAG-07). */
export const BUILDINGS_PAGE_DEFAULT = 100;
export const BUILDINGS_PAGE_MAX = 500;

/**
 * What the census ledger filters on.
 *
 * Every field optional and composable — the page's filters are checkboxes and
 * selects that stack, so any subset has to be a valid query.
 */
export const buildingFilterSchema = z.object({
  /**
   * Structures *standing on* this عقار — filed under it, or covering it as one of
   * their `sharedParcelNumbers`. The sector filter, by contrast, reads only the
   * parcel a building is filed under (D13).
   */
  // In Latin digits, as a building's own رقم العقار is saved (`propertyNumberField`).
  parcelNumber: z
    .string()
    .trim()
    .max(40)
    .transform((value) => normalizeDigits(value))
    .optional(),
  zoneId: uuid.optional(),
  structureType: structureTypeSchema.optional(),
  /** «نوع المبنى» (0106). */
  buildingTypeId: uuid.optional(),
  lifecycleStatus: buildingLifecycleSchema.optional(),
  surveyStatus: surveyStatusSchema.optional(),
  damageLevel: damageLevelSchema.optional(),
  /**
   * Matches `code`, `name`, `postedNumber` or the parcel — a shared parcel by its
   * whole number — which is what a clerk actually types.
   */
  search: z.string().trim().max(120).optional(),
  /**
   * «بلا مدخل مُثبت» — structures nobody has stood at and pinned.
   *
   * A building may be created from a desk, and one created from the
   * registration form always is: D19 refuses to guess an entrance, because the
   * parcel centroid is the middle of a plot where no building stands and is
   * identical for every structure on it. A null pin is therefore the honest
   * record of "nobody has located this yet" — but left unlistable it is
   * invisible debt. This is what turns it into a dispatch list.
   */
  hasEntrance: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((value) => value === true || value === 'true')
    .optional(),
  limit: z.coerce.number().int().min(1).max(BUILDINGS_PAGE_MAX).default(BUILDINGS_PAGE_DEFAULT),
  offset: z.coerce.number().int().min(0).default(0),
});

export type BuildingFilter = z.infer<typeof buildingFilterSchema>;

/**
 * The query of a collection worklist — «يتطلب مراجعة», «وحدات غير ممسوحة»,
 * «بانتظار إعادة الكشف».
 *
 * Validated like every other query (root rule 6): Express hands a repeated
 * `?search=` over as an array, and an unvalidated `.trim()` on it was a 500.
 * The search is capped because it feeds several `ILIKE` predicates.
 *
 * `owner` is an admin's filter over whose work it is: a staff id, or
 * `UNASSIGNED` for work whose officer is gone — never recorded, or archived.
 * It is honoured only for a role that sees everyone's work; an officer's list
 * is narrowed to their own whatever is sent.
 */
export const WORKLIST_UNASSIGNED = 'UNASSIGNED';

/** A page of a worklist (`worklistQuerySchema`): the default and the most one request may ask for (PAG-07). */
export const WORKLIST_PAGE_DEFAULT = 25;
export const WORKLIST_PAGE_MAX = 100;

export const worklistQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  owner: z.union([uuid, z.literal(WORKLIST_UNASSIGNED)]).optional(),
  limit: z.coerce.number().int().min(1).max(WORKLIST_PAGE_MAX).default(WORKLIST_PAGE_DEFAULT),
  offset: z.coerce.number().int().min(0).default(0),
});

export type WorklistQuery = z.infer<typeof worklistQuerySchema>;

/**
 * One row of «بانتظار إعادة الكشف»: a structure or a flat whose current
 * reading says nobody can live in it, waiting for the visit after repair.
 */
export interface ReinspectionRow {
  assessmentId: string;
  /** What the reading is about. A building-level reading stands for every flat in it. */
  target: 'BUILDING' | 'UNIT';
  buildingId: string;
  buildingCode: string;
  buildingName: string | null;
  parcelNumber: string | null;
  unitId: string | null;
  unitCode: string | null;
  level: string;
  /** Explicitly «غير صالحة» (false), or null on a reading from before the question. */
  habitable: boolean | null;
  /** The planned day, `YYYY-MM-DD`, or null when none was set. */
  reinspectAt: string | null;
  assessedAt: string;
  assessedById: string | null;
  assessedByName: string | null;
}

export interface ReinspectionsPage {
  items: ReinspectionRow[];
  total: number;
  /** Of `total`, the ones whose planned day has passed. */
  overdue: number;
  /** Whether the caller sees everyone's readings, not only their own. */
  seesAll: boolean;
}

/**
 * One row of «شغور بحاجة إلى تأكيد» (BF-2A, D8): a flat that reads «شاغرة» or
 * «قيد الإنجاز» with nobody living in it, and no «تأكيد الشغور» observed this
 * calendar year — its occupancy fee is held until an officer confirms it. A
 * standing report awaiting the office's confirmation (D-5) is on it whatever
 * its year: a report proves no relief until a confirming role confirms it.
 */
export interface VacancyToConfirmRow {
  unitId: string;
  unitCode: string;
  floor: number;
  /** «شاغرة» or «قيد الإنجاز»: the state that claims the relief. */
  unitStatus: 'VACANT' | 'UNDER_CONSTRUCTION';
  buildingId: string;
  buildingCode: string;
  buildingName: string | null;
  parcelNumber: string | null;
  /** The day last year's confirmation was observed (`YYYY-MM-DD`, Beirut), when one stands but lapsed; null when none ever did, and on a report. */
  lapsedOn: string | null;
  /** Whether the standing vacancy is a report awaiting the office's confirmation (D-5). */
  awaitingConfirmation: boolean;
  /** The day the standing report was observed (`YYYY-MM-DD`, Beirut); null unless `awaitingConfirmation`. */
  reportedOn: string | null;
  /**
   * Whose: whoever wrote the standing row (the reporter of a report, the
   * officer of a lapsed confirmation), else whoever put the building on the census.
   */
  officerId: string | null;
  officerName: string | null;
}

export interface VacanciesToConfirmPage {
  items: VacancyToConfirmRow[];
  total: number;
  /** Of `total`, the flats whose confirmation stood and lapsed on 31 December. */
  lapsed: number;
  /** Of `total`, the flats whose standing vacancy is a report awaiting the office's confirmation (D-5). */
  awaiting: number;
  /** Whether the caller sees everyone's, not only their own. */
  seesAll: boolean;
}
