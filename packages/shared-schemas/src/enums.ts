import { z } from 'zod';

/**
 * Domain enums. Values are stable machine identifiers (never translated);
 * Arabic display labels live in `labels.ts` so the wire format stays language-neutral.
 */

/**
 * Every enum in this file is driven by a fixed choice control (a `ChoiceCard`
 * or `Select`) in the wizard, never free text — so the only failure a citizen
 * can actually produce is "nothing chosen yet". One Arabic message covers that
 * (and, defensively, an unexpected value) rather than leaning on Zod's default
 * English "Required" / "Invalid enum value" text, which is what a bare
 * `z.enum(...)` falls back to for both cases.
 */
function arabicEnum<T extends readonly [string, ...string[]]>(values: T, message: string) {
  return z.enum(values as unknown as [T[number], ...T[number][]], {
    error: message,
  });
}

/**
 * Whether this person lives in the town — which decides how much the register
 * asks about them.
 *
 * `RESIDENT` is a household file: identity, household, blood type, the lot.
 *
 * `NON_RESIDENT_OWNER` — «غير مقيم في البلدة» — is somebody who lives elsewhere
 * (Tyre, Beirut, Abidjan) and holds something here: they **own** property, or
 * they **rent or occupy something nobody lives in** — a shop they run, an
 * office, a clinic, a warehouse, a plot they farm. Such a person is recorded so
 * the register can say who owns or runs the property and how to reach them,
 * nothing more. The rental-value fee falls on the occupant whether owner or
 * tenant (Law 60/1988, Art. 3–4), and the occupancy notice names the occupant
 * *and where they live* (Art. 14); nothing in the law needs their household,
 * and asking for it is collection the purpose does not justify (Law 81/2018,
 * Art. 87).
 *
 * **The stored value still says OWNER, and that is a known misnomer.** It was
 * named when the record held owners only (migration 0040), and 0040 was applied
 * before the record was widened to tenants of non-dwelling units on 2026-09-13.
 * Renaming an enum value is a one-way change the deploy rules keep out of a
 * routine release, so the value stays and the label says what it means. Read it
 * as «not resident».
 *
 * The one rule that keeps the record honest: a tenancy or free occupancy on it
 * must be of a unit nobody lives in — see `DWELLING_UNIT_TYPE`. Somebody who
 * rents a flat and lives in it lives in the town.
 *
 * Decided by where the person *lives most of the year*, never by محل القيد:
 * plenty of people registered in the town live in Beirut, and the reverse.
 *
 * Two owners of record that are not a living person (migration 0076; the
 * user's decision, 2026-10-07):
 *
 * `ESTATE` — «تركة (ورثة المرحوم …)». The owner died and the heirs have not
 * partitioned. A dead man cannot be billed, sign a receipt or pay, so the owner
 * of record becomes his estate: his own file, converted in place (his cards,
 * flats and bills stay on it), shown as «ورثة المرحوم …» (`citizenDisplayName`).
 * It owns and nothing else — whoever lives in or uses the flat (the widow, a
 * tenant) is filed in their own name and pays the occupancy fee; an empty flat's
 * owner-borne charges fall on the heirs collectively.
 *
 * `INSTITUTION` — «جهة أو وقف». A waqf, a council, a public body, so a mosque
 * or a municipal hall never stands with no owner (an ownerless flat bills
 * nobody and reads as broken data). Like a non-resident it may own anything and
 * rent or occupy premises nobody lives in — a waqf uses its mosque hall.
 *
 * Neither is a household: no mother's name, gender, nationality or residency is
 * asked, the phone is optional (a representative's, in the local contact
 * fields), and every population count that reads `RESIDENT` leaves both out.
 */
export const CITIZEN_RESIDENCE = ['RESIDENT', 'NON_RESIDENT_OWNER', 'ESTATE', 'INSTITUTION'] as const;
export const citizenResidenceSchema = arabicEnum(CITIZEN_RESIDENCE, 'نوع الملف غير صالح');
export type CitizenResidence = z.infer<typeof citizenResidenceSchema>;

/**
 * The file types that are not a household — on the register to say who owns
 * (and, for a non-resident or an institution, rents or runs) a unit. They share
 * the form's short shape and the rule that none of them lives in a dwelling.
 */
export const OWNER_RECORD_RESIDENCE = ['NON_RESIDENT_OWNER', 'ESTATE', 'INSTITUTION'] as const;

/** Whether this file is not a household — see `OWNER_RECORD_RESIDENCE`. */
export function isOwnerRecord(residence: string | null | undefined): boolean {
  return residence != null && (OWNER_RECORD_RESIDENCE as readonly string[]).includes(residence);
}

/** The owner-record kinds that are not a living person — see `isNonPersonRecord`. */
export const NON_PERSON_RESIDENCE = ['ESTATE', 'INSTITUTION'] as const;

/**
 * Whether this owner of record is not a living person — an estate or an
 * institution: no phone required, no duplicate-person checks by mother or
 * gender, never merged with a person's file.
 */
export function isNonPersonRecord(residence: string | null | undefined): boolean {
  return residence != null && (NON_PERSON_RESIDENCE as readonly string[]).includes(residence);
}

/**
 * Who an article is published as on Day3ati (`kind` of a publisher). The four
 * values are Day3ati's own, written as it sends and takes them: never rename one.
 */
export const NEWS_PUBLISHER_KIND = ['municipality', 'department', 'committee', 'organization'] as const;
export const newsPublisherKindSchema = arabicEnum(NEWS_PUBLISHER_KIND, 'نوع الناشر غير صالح');
export type NewsPublisherKind = z.infer<typeof newsPublisherKindSchema>;

/**
 * Where a News article stands on Day3ati. The four values are its own, as it
 * sends and takes them: never rename one. A draft is being written; scheduled
 * waits for its `publishAt`; published is in the feed; archived is out of it
 * and can be published again.
 */
export const NEWS_ARTICLE_STATUS = ['draft', 'scheduled', 'published', 'archived'] as const;
export const newsArticleStatusSchema = arabicEnum(NEWS_ARTICLE_STATUS, 'حالة الخبر غير صالحة');
export type NewsArticleStatus = z.infer<typeof newsArticleStatusSchema>;

/*
  Complaints on Day3ati («الشكاوى»). Every value in the six lists below is
  Day3ati's own, written as it sends and takes it: never rename one.
*/

/** The step of a report's life a status belongs to. A status never changes stage. */
export const COMPLAINT_STAGE = ['new', 'inProgress', 'resolved', 'rejected'] as const;
export const complaintStageSchema = arabicEnum(COMPLAINT_STAGE, 'مرحلة الشكوى غير صالحة');
export type ComplaintStage = z.infer<typeof complaintStageSchema>;

export const COMPLAINT_PRIORITY = ['low', 'normal', 'high', 'urgent'] as const;
export const complaintPrioritySchema = arabicEnum(COMPLAINT_PRIORITY, 'الأولوية غير صالحة');
export type ComplaintPriority = z.infer<typeof complaintPrioritySchema>;

/** The colour family of a status badge. */
export const COMPLAINT_TONE = ['neutral', 'info', 'warning', 'success', 'danger'] as const;
export const complaintToneSchema = arabicEnum(COMPLAINT_TONE, 'لون الحالة غير صالح');
export type ComplaintTone = z.infer<typeof complaintToneSchema>;

/** Where a report came from. */
export const COMPLAINT_SOURCE = ['app', 'dashboard', 'municipalityApp'] as const;
export type ComplaintSource = (typeof COMPLAINT_SOURCE)[number];

/** What one line of a report's timeline records. */
export const COMPLAINT_EVENT_TYPE = [
  'submitted',
  'statusChanged',
  'statusRetired',
  'assigned',
  'categoryChanged',
  'publicReply',
  'internalNote',
  'merged',
  'rated',
] as const;
export type ComplaintEventType = (typeof COMPLAINT_EVENT_TYPE)[number];

/** A photo is `processing` for a moment after it is sent, then `ready`, or `failed`. */
export const COMPLAINT_PHOTO_STATUS = ['processing', 'ready', 'failed'] as const;
export type ComplaintPhotoStatus = (typeof COMPLAINT_PHOTO_STATUS)[number];

export const GENDER = ['MALE', 'FEMALE'] as const;
export const genderSchema = arabicEnum(GENDER, 'الجنس مطلوب');
export type Gender = z.infer<typeof genderSchema>;

/** صفة الإقامة — classifies the person, never the property. */
export const RESIDENT_STATUS = ['REFUGEE', 'DISPLACED', 'VILLAGE_RESIDENT'] as const;
export const residentStatusSchema = arabicEnum(RESIDENT_STATUS, 'صفة الإقامة مطلوبة');
export type ResidentStatus = z.infer<typeof residentStatusSchema>;

export const IDENTITY_DOC_TYPE = [
  'NATIONAL_ID',
  'FAMILY_RECORD',
  'DRIVER_LICENSE',
  'PASSPORT',
] as const;
export const identityDocTypeSchema = arabicEnum(IDENTITY_DOC_TYPE, 'نوع وثيقة الإثبات مطلوب');
export type IdentityDocType = z.infer<typeof identityDocTypeSchema>;

/** الحالة الاجتماعية — asked in step 2 alongside the rest of the household picture. */
export const MARITAL_STATUS = ['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED'] as const;
export const maritalStatusSchema = arabicEnum(MARITAL_STATUS, 'الحالة الاجتماعية مطلوبة');
export type MaritalStatus = z.infer<typeof maritalStatusSchema>;

/**
 * How the person registering relates to the property — الشاغل, with a ل.
 *
 * It classifies the *person*, never the building; `UNIT_STATUS` below is the
 * one that describes the building, and the two are one Arabic dot apart on a
 * phone screen. They are kept in different controls, in different parts of the
 * card, and neither is ever rendered as the bare word.
 *
 * `FREE_OCCUPANT` — «شاغل بتسامح» — is the third case Lebanese practice has
 * always had and this register could not write down: a son in his father's
 * flat, a caretaker in the owner's ground floor, a family in a relative's
 * empty house. No بدل is paid, so they are not a مستأجر; no deed names them,
 * so they are not a مالك. Recording them as a tenant (the only prior option)
 * puts a tenancy in the register that does not exist, which is wrong in law
 * and quietly corrupts every count of how much of the town is rented.
 *
 * What they share with a tenant is the part that matters to the municipality:
 * they are the شاغل, so the القيمة التأجيرية and رسم النظافة fall on them,
 * and the owner still has to be named. What differs is that there is no عقد
 * إيجار to attach and often no phone number for a relative abroad — see
 * `occupancyBranch` in `property.schema.ts`, which requires the name and not
 * the number.
 */
export const OCCUPANCY_TYPE = ['OWNER', 'TENANT', 'FREE_OCCUPANT'] as const;
export const occupancyTypeSchema = arabicEnum(OCCUPANCY_TYPE, 'نوع الإشغال مطلوب');
export type OccupancyType = z.infer<typeof occupancyTypeSchema>;

/** Every occupancy that is not the owner, and so names someone else's property. */
export const NON_OWNER_OCCUPANCY = ['TENANT', 'FREE_OCCUPANT'] as const;

/**
 * حالة الوحدة — شاغرة, with an ر. A statement about the *unit*.
 *
 * Only an owner is ever asked. A مستأجر or a شاغل بتسامح **is** the occupant
 * of the unit they are filing, so asking them whether it is empty is a
 * contradiction the form does not pose — see `PropertyCard`.
 *
 * `RENTED` is the value that earns this enum its place, and it is not the one
 * anybody asks for first. A مبنى of ten flats is filed once by its owner, and
 * each tenant files their own card for the flat they live in — so the same
 * apartment is in the register twice, under two citizens, by design (ownership
 * and occupancy are different facts about it). Under a `PER_UNIT` notice that
 * is two charges for one flat unless something says which of the two rows is
 * the tenancy. This is that something.
 *
 * `FREE_OCCUPIED` — «مشغولة بتسامح» — is the same escape for the third way of
 * being the شاغل, and it was missing. `OCCUPANCY_TYPE.FREE_OCCUPANT` above
 * describes the *person* living in a relative's flat without بدل; this
 * describes the *unit* they are in, from the owner's side. Without it an owner
 * whose son occupies the flat had no true answer: not `RENTED` (there is no
 * lease, and writing one here is the falsehood `FREE_OCCUPANT` exists to
 * refuse), not `VACANT` (somebody is in it), not `UNDER_CONSTRUCTION`. They
 * picked `OWNER_OCCUPIED` or left it blank, and both read as "the owner is the
 * شاغل" — so the owner was charged the occupancy fee *and* the son was charged
 * it on his own card. The same double-count `RENTED` ends for tenancies, left
 * standing for the one arrangement whose occupants are least able to argue.
 *
 * It also made the register's own figures dishonest in whichever direction the
 * owner guessed: a شاغل بتسامح counted as rented stock, or as owner-occupied.
 *
 * `VACANT` and `UNDER_CONSTRUCTION` are the two ways a unit has no شاغل at
 * all, which is what رسم الإشغال and رسم النظافة are levied on. They are kept
 * apart rather than folded into one «فارغة» because they are exempt for
 * different reasons and a municipality may well treat them differently — a
 * finished flat between tenants is not a shell with no roof on it.
 */
export const UNIT_STATUS = [
  'OWNER_OCCUPIED',
  'RENTED',
  'FREE_OCCUPIED',
  /**
   * «مسكن موسمي» — kept for owners who live outside the town and use it on
   * visits: an expatriate family's flat opened for July and August.
   *
   * Not `VACANT`: it is furnished and at the owner's disposal, so it cannot be
   * offered to let or to shelter a displaced household, which is what vacancy
   * lists get used for. Not `OWNER_OCCUPIED`: nobody lives in it most of the
   * year, and counting it as a resident household inflates the population.
   *
   * Deliberately in **neither** `UNOCCUPIED_UNIT_STATUS` nor
   * `OCCUPIED_BY_OTHERS`, so the owner still bears the occupancy fee. Law
   * 60/1988 levies the fee on actual occupancy (Art. 11), but هيئة التشريع
   * والاستشارات 725/2003 presumes a building occupied until a تصريح بالشغور is
   * filed — so without one the full year is owed, and how a declaration
   * shortens it is the council's decision, not this enum's. The unit records
   * the facts that decision needs: `presenceMonths`, `ownerLastStayAt` and
   * `vacancyDeclaredAt`.
   */
  'SEASONAL',
  'VACANT',
  'UNDER_CONSTRUCTION',
] as const;
export const unitStatusSchema = arabicEnum(UNIT_STATUS, 'حالة الوحدة غير صالحة');
export type UnitStatus = z.infer<typeof unitStatusSchema>;

/**
 * The statuses that mean nobody is in there.
 *
 * One set covering both, because every rule written against vacancy so far
 * wants both: a fee on الإشغال is not owed by an empty flat *or* by an
 * unfinished one. Kept as a named export rather than inlined at each call
 * site so that adding a fourth unoccupied state later is one edit and not a
 * search for `=== 'VACANT'`.
 */
export const UNOCCUPIED_UNIT_STATUS = ['VACANT', 'UNDER_CONSTRUCTION'] as const;

/**
 * The states in which somebody *other than the owner* is the شاغل.
 *
 * The owner's exemption from an occupant-borne fee (النظافة, القيمة التأجيرية)
 * is not "this flat is rented" — it is "somebody else is the one inside, and
 * they are billed on their own card". `RENTED` was the only way to say that,
 * so the exemption was written as `!== 'RENTED'` at its one call site and a
 * شاغل بتسامح fell straight through it.
 *
 * A named set rather than a second inline comparison, for the reason
 * `UNOCCUPIED_UNIT_STATUS` above gives and this enum has now proven twice:
 * the condition grows, and a growing condition spelled out at each call site
 * is a search for `=== 'RENTED'` that somebody eventually loses.
 *
 * Deliberately **disjoint from** `UNOCCUPIED_UNIT_STATUS` rather than a
 * superset of it. Both exempt the owner and they are not the same finding: a
 * vacant flat has nobody to bill, and a tenanted one has somebody else. Fold
 * them together and the register can no longer answer how much of the town is
 * occupied — which is most of what the census is for.
 */
export const OCCUPIED_BY_OTHERS = ['RENTED', 'FREE_OCCUPIED'] as const;

/**
 * Statuses in which the **owner** is still the one billed for occupancy, even
 * though nobody lives there all year.
 *
 * Named so the third way a status can land in `bearsFee` is a decision on the
 * page rather than a value that fell through two lists — the memory of how
 * `FREE_OCCUPIED` once did exactly that is why every status must be classified
 * somewhere. See `SEASONAL` for why the owner bears it.
 */
export const OWNER_BILLED_WHILE_ABSENT = ['SEASONAL'] as const;

/**
 * Whether this unit's شاغل is somebody other than its owner — **false for
 * null**, exactly as `isUnoccupied` is, and for the same reason: a unit nobody
 * was asked about is billed, and the resident who is owed the exemption comes
 * and says so.
 */
export function isOccupiedByOthers(status: string | null | undefined): boolean {
  return status != null && (OCCUPIED_BY_OTHERS as readonly string[]).includes(status);
}

/**
 * The حالة الوحدة implied by a person's capacity in it — the census's answer
 * to a question the owner's card asks separately.
 *
 * Who is in a flat is recorded in `UnitOccupancy`; what the flat's state is
 * lives in `unitStatus` on two other rows. They are two statements of one fact
 * maintained by two different screens, and nothing connected them: recording a
 * مستأجر never made the unit «مؤجرة», so the owner's card went on saying
 * «مشغولة من المالك» and both parties were billed for the flat.
 *
 * `OWNER` returns null on purpose. An owner in the occupancy table says
 * nothing about whether they *live* there — the deed is not a statement of
 * residence, and an owner abroad with a tenant downstairs is the case this
 * whole join table exists for (D2). Only a non-owner spell settles the state.
 */
export function unitStatusForRole(role: string | null | undefined): UnitStatus | null {
  if (role === 'TENANT') return 'RENTED';
  if (role === 'FREE_OCCUPANT') return 'FREE_OCCUPIED';
  return null;
}

/**
 * Whether this unit has no occupant — and, crucially, **false for null**.
 *
 * A unit whose status was never recorded is not thereby empty; it is a unit
 * nobody was asked about. Reading the absence as vacancy would exempt every
 * row written before this field existed and every row an officer skipped,
 * which is silent under-collection of exactly the kind `isUnsurveyed` exists
 * to refuse. The unmarked unit is billed, and a resident who is owed the
 * exemption comes and says so — an error someone can see and correct.
 */
export function isUnoccupied(status: string | null | undefined): boolean {
  return status != null && (UNOCCUPIED_UNIT_STATUS as readonly string[]).includes(status);
}

export const PROPERTY_TYPE = ['BUILDING', 'HOUSE', 'LAND', 'TENT'] as const;
export const propertyTypeSchema = arabicEnum(PROPERTY_TYPE, 'نوع العقار مطلوب');
export type PropertyType = z.infer<typeof propertyTypeSchema>;

/**
 * What one unit inside a parcel actually is.
 *
 * Wider than the original three (شقة/عيادة/محل) because the list stopped being
 * only a description the moment fees could be assessed per unit: a rate table
 * can only distinguish what this enum distinguishes, so a محل and a مستودع
 * being the same value here means the municipality cannot charge them
 * differently even if its own schedule of fees does.
 *
 * `INDEPENDENT_HOUSE` is the one that looks redundant next to the `HOUSE`
 * property type and is not. `HOUSE` describes a whole card — a dwelling that is
 * the only thing on its parcel. This describes one standalone dwelling among
 * several structures sharing a parcel, which is exactly the case this taxonomy
 * could not express before.
 */
export const UNIT_TYPE = [
  'APARTMENT',
  'INDEPENDENT_HOUSE',
  'CLINIC',
  'OFFICE',
  'SHOP',
  'WAREHOUSE',
  /**
   * كراج — the accessory beside a house, not a commercial garage.
   *
   * Its own type rather than a `WAREHOUSE` with a note, because the two are
   * rated differently and a rate is not a note: a مستودع is a business
   * premises, a كراج is the lock-up attached to a dwelling. Filing one as the
   * other puts a household's garage on the assessment roll as commercial
   * floor space.
   *
   * Never a dwelling — absent from `DWELLING_UNIT_TYPE` below, so a
   * non-resident may hold one without it making them a household in the town.
   */
  'GARAGE',
  /**
   * طابق أعمدة — the open floor a building stands on, and the one value here
   * that describes no premises at all.
   *
   * Every other unit type answers «what is this space used as». This one
   * answers «why is there a floor here with nothing in it»: a ground level of
   * columns carrying the block above, with no walls, no door and no address.
   * It exists in this enum for one reason — the matrix is a picture of the
   * structure, and a building drawn without its pilotis has its floors off by
   * one. Flat 5 on the third floor is the fourth level up from the street; an
   * officer standing outside counting windows, and a collector looking for a
   * door, both need the drawing to agree with the wall in front of them.
   *
   * So it is a unit in exactly one sense — it occupies a row in the grid — and
   * in none of the others. It is not occupiable (`isStructuralUnitType` below
   * is what says so, and both doors that create an occupancy consult it), not
   * billable (deliberately absent from `FEE_TARGET_CATEGORY` — see the note
   * there, because `GARAGE` established the opposite habit), not a dwelling,
   * not counted in a building's `unitsTotal` or in the survey denominator
   * (migration 0052), and never offered on the citizen form: a person cannot
   * be registered against it, so asking an officer filling a household's file
   * to consider it is offering them a mistake.
   *
   * `MATRIX_UNIT_TYPES` in `unit-fields.tsx` is the only list that carries it.
   */
  'PILOTIS',
  /**
   * طابق فارغ — a floor that is built but holds no unit yet.
   *
   * The sibling of `PILOTIS` and not the same thing, and the difference is
   * *time* rather than shape. A طابق أعمدة is what the building is: open
   * columns, by design, for ever. An empty floor is what the building is
   * *today* — a slab poured and left «على العظم», a level the owner has not
   * partitioned, a storey finished after the ones above it. It is expected to
   * become real units, and retyping this block into شقق is the ordinary end of
   * its life rather than a correction.
   *
   * Kept out of `UnitStatus` deliberately, and this is the distinction that
   * matters most. «شاغرة» says *a unit exists and nobody is in it* — it is
   * billable, its owner can claim the vacancy exemption (Law 60/1988 Art. 11),
   * and it counts in the census as a unit. An empty floor has no unit at all:
   * nothing to bill, nobody to exempt, nothing to survey. Recording one as a
   * «شقة شاغرة» invents a flat, and every count, coverage figure and assessment
   * roll then carries it.
   *
   * Nor is it `BuildingLifecycle.UNDER_CONSTRUCTION`, which describes a whole
   * structure. A block with three finished floors and two shells is the common
   * case here and neither value alone can say so.
   */
  'EMPTY_FLOOR',
] as const;
export const unitTypeSchema = arabicEnum(UNIT_TYPE, 'نوع الوحدة مطلوب');
export type UnitType = z.infer<typeof unitTypeSchema>;

/**
 * The unit types that describe structure rather than premises.
 *
 * A set rather than an `=== 'PILOTIS'`, because the question it answers is
 * general and recurs — which it did, immediately: «طابق فارغ» was the second,
 * and a roof plant room or a shared stairwell block would be the next. Every
 * refusal in the codebase asks *this*, never the value, so the second one cost
 * one entry here and no guard changed.
 *
 * `isDwellingUnitType` is a narrower question and not the complement of this
 * one: a محل is neither a dwelling nor structural. The two are independent.
 */
export const STRUCTURAL_UNIT_TYPE = ['PILOTIS', 'EMPTY_FLOOR'] as const;

/**
 * Whether this unit is a part of the building rather than a space in it —
 * which is to say, whether registering a person against it is meaningless.
 *
 * Deliberately total on `string`: the callers are guards, and a guard that
 * only recognises the values its caller remembered to narrow to is a guard
 * with a hole in it. An unknown type answers `false` — occupiable — because
 * the safe default for a taxonomy that widens is to keep refusing only what is
 * named here.
 */
export function isStructuralUnitType(type: string | null | undefined): boolean {
  return type != null && (STRUCTURAL_UNIT_TYPE as readonly string[]).includes(type);
}

/**
 * The unit types somebody *lives* in — شقة and منزل مستقل.
 *
 * The line a non-resident record turns on (see `CITIZEN_RESIDENCE`). A person
 * who lives outside the town may own anything here, and may rent or occupy
 * what nobody lives in — a محل، مكتب، عيادة، مستودع or a plot of land. Renting a
 * dwelling and living in it makes them a household in the town, with a file of
 * their own; renting one and *not* living in it means the unit is being used as
 * something else, and its type is what should be corrected — the rental-value
 * rate itself differs by use (Law 60/1988, Art. 12: 5% residential, 7% other).
 */
export const DWELLING_UNIT_TYPE = ['APARTMENT', 'INDEPENDENT_HOUSE'] as const;

export function isDwellingUnitType(type: string | null | undefined): boolean {
  return type != null && (DWELLING_UNIT_TYPE as readonly string[]).includes(type);
}

export const LAND_TYPE = ['AGRICULTURAL', 'INDUSTRIAL'] as const;
export const landTypeSchema = arabicEnum(LAND_TYPE, 'نوع الأرض مطلوب');
export type LandType = z.infer<typeof landTypeSchema>;

// ───────────────────────────  Building census  ───────────────────────────
//
// The vocabulary of the *structure*, as opposed to the vocabulary of the
// citizen's property card above it. The two describe the same town and answer
// different questions: a card says what one person filed about what they hold,
// a building row says what stands on a parcel whether or not anyone has ever
// been surveyed inside it. See docs/building-census-plan.md §3.

/**
 * What physically stands on a parcel.
 *
 * Kept separate from `PROPERTY_TYPE` rather than reused, because the two ask
 * different questions and folding them together would produce a third,
 * ambiguous one. `PropertyType.BUILDING` covers an apartment block, a shopping
 * arcade and a hangar alike — adequate for "which fields does this card
 * render", useless for "what is this structure and what units should it have".
 * The explicit correspondence lives in `STRUCTURE_TYPE_MAP` below and nowhere
 * else.
 */
export const STRUCTURE_TYPE = [
  'RESIDENTIAL_BUILDING',
  'INDEPENDENT_HOUSE',
  'COMMERCIAL_CENTER',
  'WAREHOUSE_HANGAR',
  'MIXED_USE',
  /**
   * A mapped informal settlement or shelter cluster, registered deliberately as
   * one structure on a parcel.
   *
   * Not what an ordinary tent card becomes. A خيمة filed by a refugee stays a
   * bare `PropertyEntry`: tents have no permanent cadastral footprint, no fixed
   * entrance to navigate to and no floor matrix, and they move between
   * agricultural plots by season — so minting a one-unit building shell for
   * each would corrupt every building-density, structural-inventory and
   * war-damage figure the census exists to produce. This value is for the
   * opposite case, where a field inspector means to put a whole settlement on
   * the map as something to revisit.
   */
  'TENT_SHELTER',
  /**
   * «منشأة عامة / خدماتية» — a school, a dispensary, the municipality's own hall
   * (migration 0105; decision 4 of 2026-11-16). The behaviour behind the building
   * types an administrator adds for public and service buildings (`building_types`,
   * 0106). Its units start as offices; a dispensary's type starts them as clinics.
   * Not `FeeExemptionReason.PUBLIC_FACILITY`: a building's type exempts nothing.
   */
  'PUBLIC_INSTITUTION',
] as const;
export const structureTypeSchema = arabicEnum(STRUCTURE_TYPE, 'نوع المنشأة مطلوب');
export type StructureType = z.infer<typeof structureTypeSchema>;

/**
 * Where a structure stands in its own life, as distinct from what kind of thing
 * it is and from what condition it is in.
 *
 * The third axis the census was missing. `STRUCTURE_TYPE` says *what* is on the
 * parcel and `DAMAGE_LEVEL` says what has happened *to* it — neither can say
 * that the thing is a poured foundation, or a permit nobody ever built against.
 * Before this, an officer standing in front of a half-built shell had two
 * options: invent a `RESIDENTIAL_BUILDING` with a fictional matrix, which then
 * counts in every occupancy and coverage figure the census produces, or record
 * nothing at all and leave the parcel looking unvisited.
 *
 * The ladder is the Dutch BAG's *pand* lifecycle, minus the states that only
 * exist because their register is driven by permit paperwork we do not receive
 * (`Pand in gebruik (niet ingemeten)`, `Verbouwing pand`, `Sloopvergunning
 * verleend`). What is kept is the part a surveyor can establish by looking:
 * whether it is permitted, going up, standing and used, standing and abandoned,
 * gone, or abandoned before it was ever finished.
 *
 * Deliberately **not** merged into `DAMAGE_LEVEL` — that is D5 restated one
 * level up. A building under construction has no damage history to overwrite,
 * and a demolished-by-choice building is a different fact from a collapsed one.
 */
export const BUILDING_LIFECYCLE = [
  /** رخصة بناء صادرة — permitted, nothing on the ground yet. */
  'PERMITTED',
  /** قيد الإنشاء — foundations poured or higher, not yet habitable. */
  'UNDER_CONSTRUCTION',
  /** قائم ومستعمل — standing and in use. The overwhelming default. */
  'IN_USE',
  /**
   * مهجور — standing, structurally there, nobody using it as intended.
   *
   * Counted as occupiable below, and that is not an oversight: an abandoned
   * building with squatters or a displaced family in it is exactly the case a
   * war-damage census exists to find, and excluding it from the denominator
   * would hide those households from every coverage figure.
   */
  'DERELICT',
  /**
   * متضررة من الحرب وغير مسكونة — still standing, damaged badly enough that
   * nobody is in it.
   *
   * **Standing is the operative word.** The structure is visible, its storeys
   * are countable from the street, and its flats are recorded exactly as any
   * other building's are — a damaged block's unit count is the figure a
   * reconstruction programme is costed on, and it is only knowable while the
   * building is still there to be counted. That is what separates it from
   * `DEMOLISHED`, where there is nothing left to measure.
   *
   * What separates it from `DERELICT` is the *«غير مسكونة»* half, and that is
   * a claim about occupancy, not about the shell: a derelict block may hold a
   * displaced family, so it stays in the census denominator and somebody goes
   * and knocks. This one has been established as empty, so its units are on
   * file without being counted as households waiting to be surveyed.
   */
  'WAR_DAMAGED_UNINHABITED',
  /** مهدوم — taken down. Distinct from `TOTAL_COLLAPSE`, which is damage. */
  'DEMOLISHED',
  /** لم يُنفَّذ — permitted, then abandoned or revoked. BAG's `niet gerealiseerd`. */
  'NOT_REALISED',
] as const;
export const buildingLifecycleSchema = arabicEnum(
  BUILDING_LIFECYCLE,
  'حالة المبنى الإنشائية غير صالحة',
);
export type BuildingLifecycle = z.infer<typeof buildingLifecycleSchema>;

/**
 * The lifecycle states in which a structure can hold households.
 *
 * This is the census denominator. A building that is permitted, going up,
 * demolished or never built has no doors to knock on, so counting its units as
 * «غير ممسوحة» would park permanent unreachable work on every dispatch list and
 * hold the municipality's coverage percentage below 100 for ever.
 *
 * `DERELICT` is in, for the reason given on the value itself.
 */
export const OCCUPIABLE_LIFECYCLE = ['IN_USE', 'DERELICT'] as const;

/**
 * Whether this structure's units belong in survey and occupancy figures.
 *
 * Null reads as occupiable, matching every other nullable census field in this
 * file: a building recorded before the column existed is a building somebody
 * surveyed, and defaulting it out of the denominator would silently shrink the
 * census the day the column shipped.
 */
export function isOccupiableLifecycle(status: string | null | undefined): boolean {
  return status == null || (OCCUPIABLE_LIFECYCLE as readonly string[]).includes(status);
}

/**
 * Structures with no storeys left to count, so the wizard stops asking.
 *
 * One value, and the narrowness is the point. Three other states are also
 * outside the census denominator and none of them belongs here:
 *
 * - `PERMITTED` / `UNDER_CONSTRUCTION` — an officer in front of a half-built
 *   block can count its storeys and lay out the flats it will have. Ordinary
 *   desk work before handover.
 * - `WAR_DAMAGED_UNINHABITED` — **the structure is still standing.** Its
 *   storeys are visible from the pavement and countable, and how many flats a
 *   damaged block holds is precisely the figure a reconstruction programme is
 *   built on. Uninhabited is a statement about who is inside it, not about
 *   whether it can be measured.
 *
 * Only «مهدوم» is different, and only because there is nothing there: the
 * storeys are gone, not unsafe. Asking «كم طابقاً؟» of a cleared plot invites
 * a guess, and a guessed floor count is worse than a recorded absence, because
 * everything downstream reads it as an observation.
 */
const UNSURVEYABLE_SHELL_LIFECYCLE = ['DEMOLISHED'] as const;

/**
 * The lifecycle states that say nobody can live in the building — «متضررة من
 * الحرب وغير مسكونة» and «مهدوم».
 *
 * A lifecycle is a label on the structure, set from the building editor with no
 * finding behind it, and billing does not read it. What exempts a unit from
 * fees is a damage reading that answers «غير صالحة للسكن» (the user's decision,
 * 2026-10-07): it records who judged it, when and on what, and a later reading
 * ends it. So these states are where the two can disagree — a building labelled
 * uninhabited whose units are still billed — and the editor asks for the
 * reading and «مراجعة الجودة» lists the building until it is recorded
 * (`UNINHABITED_WITHOUT_READING`).
 */
export const UNINHABITABLE_LIFECYCLE = [
  'WAR_DAMAGED_UNINHABITED',
  'DEMOLISHED',
] as const satisfies readonly BuildingLifecycle[];

export function isUninhabitableLifecycle(status: string | null | undefined): boolean {
  return status != null && (UNINHABITABLE_LIFECYCLE as readonly string[]).includes(status);
}

/**
 * The lifecycle states in which there is a structure on the ground — what a
 * re-inspection after repair can still go and look at («بانتظار إعادة الكشف»).
 *
 * Wider than `OCCUPIABLE_LIFECYCLE` on purpose: a war-damaged block nobody lives
 * in is exactly the structure waiting for its repair to be checked. A permit
 * with nothing built, a demolished building and one never realised have no
 * structure left to re-inspect.
 */
export const STANDING_LIFECYCLE = [
  'UNDER_CONSTRUCTION',
  'IN_USE',
  'DERELICT',
  'WAR_DAMAGED_UNINHABITED',
] as const satisfies readonly BuildingLifecycle[];

/**
 * Whether this structure's interior is beyond surveying — no floor count to
 * ask for, no unit matrix to paint.
 *
 * Null reads as surveyable, matching `isOccupiableLifecycle` above: an absent
 * status is a building nobody has classified, and the ordinary building is the
 * safe assumption for one.
 */
export function isUnsurveyableShell(status: string | null | undefined): boolean {
  return status != null && (UNSURVEYABLE_SHELL_LIFECYCLE as readonly string[]).includes(status);
}

/**
 * Per-unit survey progress — the state machine that makes an unsurveyed flat a
 * row rather than an absence.
 *
 * `NOT_SURVEYED` and `VISITED_NO_ANSWER` are the two the whole table exists
 * for. Before it, "nobody has ever tried this door" and "three officers have
 * stood at it and got no answer" were the same thing — nothing — and neither
 * could be dispatched against. A building's figure is a rollup of these; see
 * `isSurveyed` below and D11 in the plan.
 */
export const SURVEY_STATUS = [
  'NOT_SURVEYED',
  'VISITED_NO_ANSWER',
  'PARTIAL',
  'COMPLETE',
  'REFUSED',
  'INACCESSIBLE',
  'VACANT_CONFIRMED',
  'DEMOLISHED',
] as const;
export const surveyStatusSchema = arabicEnum(SURVEY_STATUS, 'حالة المسح غير صالحة');
export type SurveyStatus = z.infer<typeof surveyStatusSchema>;

/**
 * The statuses that count as a unit the municipality has an answer for.
 *
 * Narrow on purpose, and narrower than "the visit is over". `REFUSED` and
 * `INACCESSIBLE` end a visit without producing any of the data the census is
 * collecting, and `PARTIAL` says so in its name; counting any of them as
 * surveyed would let a coverage percentage climb while the register stayed
 * empty, which is precisely the number that would then be worthless. What is
 * left is the three outcomes that are a finding about the unit: it was
 * surveyed, it was confirmed empty, or it is no longer standing.
 *
 * Mirrored in SQL by migration 0030's `sync_building_unit_counts` trigger,
 * which maintains `Building.unitsSurveyed`. Change one and change the other, or
 * the map's colours and the ledger's percentages will quietly disagree.
 */
export const SURVEYED_STATUS = ['COMPLETE', 'VACANT_CONFIRMED', 'DEMOLISHED'] as const;

/** Whether this unit's survey produced an answer. False for null, as ever. */
export function isSurveyed(status: string | null | undefined): boolean {
  return status != null && (SURVEYED_STATUS as readonly string[]).includes(status);
}

/**
 * The survey statuses that recording an occupant lifts to `COMPLETE`: exactly
 * the ones that are not yet an answer, i.e. `SURVEY_STATUS` minus
 * `SURVEYED_STATUS`.
 *
 * Recording who holds a flat produces the data the census collects. Any
 * status that means "we do not have that data yet" is answered by it, and
 * `REFUSED` and `INACCESSIBLE` are among them — see `SURVEYED_STATUS` above,
 * which leaves them out of the coverage figure for exactly that reason. The
 * refusal or the locked door was an attempt; a household recorded on the flat
 * afterwards is the answer that attempt did not get. The follow-up case a
 * refusal opens is already closed by the same recording
 * (`CasesService.resolveForUnit`).
 *
 * The three `SURVEYED_STATUS` values are findings about the flat, and an
 * occupant is not allowed to overwrite them. `VACANT_CONFIRMED` goes through
 * its own lift (`closeActiveVacancy`), which asks before overwriting.
 * `DEMOLISHED` against a household is a contradiction for a person to resolve.
 *
 * Until 2026-09-29 each door kept its own copy of this list, all three
 * stopping at `PARTIAL`. A flat logged «رفض» and registered a week later kept
 * `REFUSED` under a household and a «مكتملة» visit, and the building's
 * «٤ من ٥ وحدة ممسوحة» never reached five. One constant, read by
 * `OccupancyWritesService.recordOccupancy`, `CensusSyncService.applyOccupancy` and
 * `LandlordLinkService` (which records what it lifted so an unlink can put it
 * back), keeps the three doors agreeing.
 */
export const OCCUPANCY_LIFTS_SURVEY_STATUS = [
  'NOT_SURVEYED',
  'VISITED_NO_ANSWER',
  'PARTIAL',
  'REFUSED',
  'INACCESSIBLE',
] as const satisfies readonly SurveyStatus[];

/** Whether recording an occupant on a unit in this state marks it surveyed. */
export function occupancyLiftsSurvey(status: string | null | undefined): boolean {
  return status != null && (OCCUPANCY_LIFTS_SURVEY_STATUS as readonly string[]).includes(status);
}

/**
 * UN-Habitat's rapid building-level damage scale, verbatim.
 *
 * Not adjusted, not simplified and not extended — it is already the vocabulary
 * of the Beirut Municipality and Bourj Hammoud assessments and of the national
 * Building Destruction and Debris Quantities Assessment, so a municipality
 * using these levels produces figures that aggregate with the national
 * reconstruction datasets instead of standing alone.
 *
 * The split carrying the most weight in practice is `UNSAFE_EVACUATE` against
 * `RESTRICTED_USE`: both are damaged buildings, and only the first means the
 * residents must be out of it tonight. Aid allocation turns on that line, which
 * is why the scale is not collapsed to "damaged / not damaged".
 *
 * **Whether anybody can live in it is a separate answer**, `habitable` on the
 * reading (migration 0071, rules in `damage-rule.ts`), and never a level of its
 * own (decision, 2026-10-05). A sixth level, `UNINHABITABLE`, was added and
 * retired before it reached production: it made the scale stop matching the
 * national datasets. Its value still exists in the database enum (0067) —
 * removing a stored enum value is destructive DDL — but 0071 converted every
 * reading that used it to `RESTRICTED_USE` with `habitable = false`, a CHECK
 * refuses it, and it is not part of this list, so the API refuses it too.
 *
 * `UNDER_CONSTRUCTION` is deliberately absent — it is a lifecycle state, it
 * already exists in `UNIT_STATUS`, and admitting it here would overwrite a
 * building's damage history with a fact about its building permit.
 */
export const DAMAGE_LEVEL = [
  'NOT_AFFECTED',
  'SAFE_MINOR_DAMAGE',
  'RESTRICTED_USE',
  'UNSAFE_EVACUATE',
  'TOTAL_COLLAPSE',
  'UNCLASSIFIED',
] as const;
export const damageLevelSchema = arabicEnum(DAMAGE_LEVEL, 'مستوى الضرر مطلوب');
export type DamageLevel = z.infer<typeof damageLevelSchema>;

/**
 * The levels that mean a structure's use is impaired — what the «متضرر» tile
 * counts and what the history colours as damage. An assessment finding a
 * building undamaged is still an assessment, and counting it would make the
 * figure rise every time an officer confirmed one was fine.
 *
 * One list for the server's count and every screen that colours a reading;
 * it was four copies, which is how a new level reaches one and not the rest.
 */
export const IMPAIRED_DAMAGE_LEVELS = [
  'RESTRICTED_USE',
  'UNSAFE_EVACUATE',
  'TOTAL_COLLAPSE',
] as const satisfies readonly DamageLevel[];

/** Whether a reading at this level means the structure's use is impaired. */
export function isImpairedDamage(level: string | null | undefined): boolean {
  return level != null && (IMPAIRED_DAMAGE_LEVELS as readonly string[]).includes(level);
}

/**
 * Where a damage reading came from, and therefore how far to trust it.
 *
 * Recorded on every assessment rather than inferred from who wrote it: a
 * satellite-derived level and an engineer's site visit disagreeing about the
 * same building is ordinary, and is information — not a conflict to be resolved
 * by overwriting one with the other.
 */
export const DAMAGE_SOURCE = [
  'FIELD_VISIT',
  'SATELLITE',
  'SELF_REPORTED',
  'OFFICIAL_REPORT',
] as const;
export const damageSourceSchema = arabicEnum(DAMAGE_SOURCE, 'مصدر التقييم مطلوب');
export type DamageSource = z.infer<typeof damageSourceSchema>;

/**
 * Why a visit did not become a registration.
 *
 * There is no `WAR_DAMAGE` here and there will not be one. A حالة is a *failed
 * visit* — something to do again — and damage is a *fact about a structure*.
 * Merge them and «مُعالجة» stops having an answer: revisited, or repaired? A
 * case may point at the `DamageAssessment` that prompted it instead, which
 * keeps the reference without conflating the two lifecycles.
 */
export const CASE_TYPE = [
  'UNIT_UNREACHABLE',
  'ACCESS_REFUSED',
  'VACANT_UNCONFIRMED',
  'OWNERSHIP_DISPUTE',
  'GENERAL_NOTE',
  /**
   * «تعارض في حالة الوحدة» (migration 0062) — the flat's records disagree in a
   * way `settleUnitStatus` cannot settle. Opened and closed by the code; the
   * flat's occupancy fee is held while the disagreement stands.
   */
  'STATUS_CONFLICT',
] as const;
export const caseTypeSchema = arabicEnum(CASE_TYPE, 'نوع الحالة غير صالح');
export type CaseType = z.infer<typeof caseTypeSchema>;

/**
 * A person's relationship to a canonical unit.
 *
 * The same three values as `OCCUPANCY_TYPE`, and deliberately a separate enum:
 * that one is a field on a citizen's property card and cannot exist without a
 * registration behind it, this one is a row on the unit matrix and routinely
 * does — an officer walking a stairwell can record that flat 3 is rented, and
 * who its owner is, before either person has a file. Keeping them apart is what
 * lets the unit-level fact outlive, or precede, the citizen-level one.
 */
export const OCCUPANCY_ROLE = ['OWNER', 'TENANT', 'FREE_OCCUPANT'] as const;
export const occupancyRoleSchema = arabicEnum(OCCUPANCY_ROLE, 'صفة الإشغال مطلوبة');
export type OccupancyRole = z.infer<typeof occupancyRoleSchema>;

/**
 * Why a spell on a unit ended — asked every time «إنهاء الإشغال» is pressed.
 *
 * The button used to end a spell with no question at all, and field inspectors
 * pressed it by mistake: a small link on the same row as the person's name, on
 * a phone. Worse, it was also pressed on purpose for the wrong reason, because
 * «تأكيد الشغور» told them to end the owner first. A reason is what separates
 * the three things an ended spell can mean, and they are not interchangeable:
 *
 *  - `MOVED_OUT` — the household left. History the municipality keeps.
 *  - `OWNERSHIP_TRANSFERRED` — an owner sold or passed the unit on. Ending an
 *    owner never means «moved out»; the deed is not a statement of residence.
 *  - `RECORDED_IN_ERROR` — the spell should never have existed. Kept, because
 *    the row is still evidence of what was entered and by whom, and hidden from
 *    the unit's history, because it is not history.
 */
export const OCCUPANCY_END_REASON = [
  'MOVED_OUT',
  'OWNERSHIP_TRANSFERRED',
  'RECORDED_IN_ERROR',
] as const;
export const occupancyEndReasonSchema = arabicEnum(
  OCCUPANCY_END_REASON,
  'يرجى تحديد سبب إنهاء الإشغال',
);
export type OccupancyEndReason = z.infer<typeof occupancyEndReasonSchema>;

/**
 * «توزيع الرسم على المالكين» — how a flat with several current owners is
 * billed (migration 0075; the user's decision, 2026-10-07).
 *
 * Lebanese inheritance makes co-heirs on one deed the normal case, and the
 * register has always recorded them — one OWNER spell each, with their أسهم.
 * Billing read neither: every co-owner's file claims the flat, the assessment
 * runs one citizen at a time, and so each was billed for the whole of it.
 *
 *  - `EQUAL` — each of the N current owners pays 1/N. The default: a flat with
 *    no choice recorded (`Unit.ownerBillingMode` NULL) is billed this way.
 *  - `BY_SHARES` — each pays their أسهم over the sum of every current owner's
 *    أسهم. Normalised by the sum, not by 2400: on a building nobody has
 *    partitioned (غير مفرز) the 2400 cover the whole building, not the flat.
 *  - `RESPONSIBLE_OWNER` — one owner, named on the unit, pays the whole; the
 *    others are not charged for this flat.
 *
 * Applies only to what an owner bears — an owner-borne notice, or an occupancy
 * notice on a flat its owners use themselves. A tenant pays for what they
 * occupy whatever the deed says. See `ownerShareOf`.
 */
export const OWNER_BILLING_MODE = ['EQUAL', 'BY_SHARES', 'RESPONSIBLE_OWNER'] as const;
export const ownerBillingModeSchema = arabicEnum(OWNER_BILLING_MODE, 'اختر طريقة توزيع الرسم');
export type OwnerBillingMode = z.infer<typeof ownerBillingModeSchema>;

/**
 * «معفاة من الرسوم» — why a unit is charged nothing at all (migration 0077).
 *
 * The exemption belongs to the unit, not to its owner and not to its status:
 * a waqf that owns the mosque and a shop it rents out is exempt on the first
 * and must still see its tenant billed on the second (the user's decision,
 * 2026-10-07), and «مؤجرة» has to stay «مؤجرة» for that tenant to be billed.
 *
 *  - `PLACE_OF_WORSHIP` «دار عبادة» — a mosque, a church, a husseiniya.
 *  - `PUBLIC_FACILITY` «مرفق عام» — the municipality's own buildings, a
 *    public school.
 *  - `OTHER` «سبب آخر» — with the reason in words (CHECK
 *    units_fee_exemption_other_note).
 *
 * Granted and lifted by a SUPER_ADMIN only, with an audit row: it takes a unit
 * off every bill.
 */
export const FEE_EXEMPTION_REASON = ['PLACE_OF_WORSHIP', 'PUBLIC_FACILITY', 'OTHER'] as const;
export const feeExemptionReasonSchema = arabicEnum(FEE_EXEMPTION_REASON, 'اختر سبب الإعفاء');
export type FeeExemptionReason = z.infer<typeof feeExemptionReasonSchema>;

// ─────────────────────  Municipal requests (migration 0092)  ─────────────────────

/**
 * What a citizen asks the municipality for (docs/municipal-requests-plan.md).
 * Which of them a municipality offers, and at what fee, is its manager's list
 * (`request_type_settings`, open decisions §20 D1); the list itself is for the
 * municipality to confirm.
 */
export const REQUEST_TYPE = [
  'CLEARANCE',
  'RESIDENCY',
  'OCCUPANCY',
  'VACANCY',
  'LEASE_REGISTRATION',
  'RENOVATION',
  'SIGNAGE',
  'OTHER',
] as const;
export const requestTypeSchema = arabicEnum(REQUEST_TYPE, 'اختر نوع المعاملة');
export type RequestType = z.infer<typeof requestTypeSchema>;

/**
 * In what capacity the applicant asks. Declared by the applicant and judged by
 * the clerk against the papers (open decisions §20 D2); nothing here encodes
 * who may ask for what.
 */
export const APPLICANT_CAPACITY = ['OWNER', 'TENANT', 'ESTATE_HEIR', 'LEGAL_AGENT', 'FREE_OCCUPANT'] as const;
export const applicantCapacitySchema = arabicEnum(APPLICANT_CAPACITY, 'اختر صفة مقدّم الطلب');
export type ApplicantCapacity = z.infer<typeof applicantCapacitySchema>;

/** Where a request stands. The transitions are in migration 0092's header. */
export const REQUEST_STATUS = [
  'AWAITING_PAYMENT',
  'IN_REVIEW',
  'READY_FOR_PICKUP',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
] as const;
export const requestStatusSchema = arabicEnum(REQUEST_STATUS, 'اختر حالة الطلب');
export type RequestStatus = z.infer<typeof requestStatusSchema>;

/** Online through the portal, or filed by a clerk at the counter (open decisions §20 D8). */
export const REQUEST_CHANNEL = ['ONLINE', 'COUNTER'] as const;
export const requestChannelSchema = arabicEnum(REQUEST_CHANNEL, 'اختر طريقة تقديم الطلب');
export type RequestChannel = z.infer<typeof requestChannelSchema>;

/** What a paper on a request is. */
export const REQUEST_ATTACHMENT_TYPE = [
  'IDENTITY',
  'OWNERSHIP_PROOF',
  'LEASE_CONTRACT',
  'POWER_OF_ATTORNEY',
  'INHERITANCE_PROOF',
  'MUKHTAR_STATEMENT',
  'OTHER',
] as const;
export const requestAttachmentTypeSchema = arabicEnum(REQUEST_ATTACHMENT_TYPE, 'اختر نوع المستند');
export type RequestAttachmentType = z.infer<typeof requestAttachmentTypeSchema>;

/**
 * What a question on a request form asks (tenant migration 0120, open decisions §29 F3). A fixed
 * catalogue: the manager chooses a type and its safe options and never types a pattern. The values
 * match `RequestFieldType` in the tenant schema, in this order; `request-form-enums.spec.ts` fails on drift.
 */
export const REQUEST_FIELD_TYPE = [
  'SHORT_TEXT',
  'LONG_TEXT',
  'INTEGER',
  'DECIMAL',
  'DATE',
  'PHONE',
  'DOCUMENT_NUMBER',
  'SINGLE_CHOICE',
  'MULTI_CHOICE',
  'YES_NO',
  'FILE',
] as const;
export const requestFieldTypeSchema = arabicEnum(REQUEST_FIELD_TYPE, 'اختر نوع السؤال');
export type RequestFieldType = z.infer<typeof requestFieldTypeSchema>;

/** Whether a form names one of the citizen's property cards (F6, D4): not asked, optional, or required. */
export const REQUEST_PROPERTY_MODE = ['NONE', 'OPTIONAL', 'REQUIRED'] as const;
export const requestPropertyModeSchema = arabicEnum(REQUEST_PROPERTY_MODE, 'اختر طريقة سؤال العقار');
export type RequestPropertyMode = z.infer<typeof requestPropertyModeSchema>;

/** A version of a form is edited as a DRAFT, then PUBLISHED once and frozen (F2). */
export const REQUEST_FORM_VERSION_STATUS = ['DRAFT', 'PUBLISHED'] as const;
export const requestFormVersionStatusSchema = arabicEnum(REQUEST_FORM_VERSION_STATUS, 'اختر حالة النسخة');
export type RequestFormVersionStatus = z.infer<typeof requestFormVersionStatusSchema>;

/**
 * The column of the citizen's file a linked field is copied from (F4). There is no value for a رقم مرجعي:
 * it is the citizen's sign-in credential, so a form can never read it (non-negotiable 7).
 */
export const REQUEST_LINKED_SOURCE = [
  'FIRST_NAME',
  'FATHER_NAME',
  'LAST_NAME',
  'MOTHER_NAME',
  'PHONE',
  'IDENTITY_NUMBER',
  'CIVIL_RECORD_NUMBER',
] as const;
export const requestLinkedSourceSchema = arabicEnum(REQUEST_LINKED_SOURCE, 'اختر مصدر الحقل من الملف');
export type RequestLinkedSource = z.infer<typeof requestLinkedSourceSchema>;

/** An answer was typed, or copied from the citizen's file (F4). */
export const REQUEST_ANSWER_ORIGIN = ['ANSWERED', 'FROM_FILE'] as const;
export const requestAnswerOriginSchema = arabicEnum(REQUEST_ANSWER_ORIGIN, 'اختر مصدر الجواب');
export type RequestAnswerOrigin = z.infer<typeof requestAnswerOriginSchema>;

/**
 * What a «تأكيد الشغور» rests on — asked every time one is recorded.
 *
 * Confirming a vacancy is not a display state: it stops the occupancy fee
 * being charged to the owner (`isUnoccupied` → `bearsFee`), so it is a finding
 * with a consequence, and the law is specific about what may support one. A
 * unit is *presumed occupied* until a تصريح بالشغور is filed on the declarant's
 * responsibility (هيئة التشريع والاستشارات 725/2003), failing to file one does
 * not make an occupied flat vacant (Shura 518/2007), and furniture is not proof
 * of occupancy either way (Shura 122/2003). So the register records which of
 * these an officer actually had:
 *
 *  - `FIELD_INSPECTION` — they stood at the door and found it empty.
 *  - `OWNER_STATEMENT` — the owner says it is empty, with no declaration filed.
 *  - `NEIGHBOUR_OR_CARETAKER` — a neighbour or ناطور said so. The weakest, and
 *    the one whose note has to name who said it.
 *  - `DECLARATION_FILED` — a تصريح بالشغور is on file. The strongest, and the
 *    only one the law itself provides for.
 *
 * Kept apart from `DamageSource` deliberately, though both answer "how do we
 * know": that one grades an engineering reading, this one grades a statement
 * about who is inside, and the two vocabularies share not one value.
 */
export const VACANCY_BASIS = [
  'FIELD_INSPECTION',
  'OWNER_STATEMENT',
  'NEIGHBOUR_OR_CARETAKER',
  'DECLARATION_FILED',
] as const;
export const vacancyBasisSchema = arabicEnum(VACANCY_BASIS, 'يرجى تحديد مستند تأكيد الشغور');
export type VacancyBasis = z.infer<typeof vacancyBasisSchema>;

/**
 * Why a confirmed vacancy was lifted — the undo, which is always available.
 *
 * Two reasons, and they are not interchangeable because they restore different
 * things:
 *
 *  - `RECORDED_IN_ERROR` — the flat was never empty. The unit goes back to
 *    whatever it said before the confirmation, which the confirmation itself
 *    stored for exactly this purpose.
 *  - `NO_LONGER_VACANT` — it was empty and is not any more. The vacancy stays
 *    true for the period it covered, so the record is closed rather than
 *    corrected, and the unit returns to «الإشغال غير محدد»: somebody is in it
 *    and the register does not yet know who, which is the presumption the law
 *    starts from and the state that bills the owner again.
 *
 * Neither deletes the confirmation. A resident disputing a bill is entitled to
 * see that the municipality called their flat empty, when, and on what basis —
 * and that is as true of a confirmation withdrawn as of one that stands.
 */
/**
 * Whether recording this person in this capacity contradicts an empty flat.
 *
 * Shared because both sides of the same question have to give the same answer:
 * the unit panel asks it to decide whether to warn the officer *before* they
 * link somebody, and `recordOccupancy` asks it to decide whether to refuse
 * without an acknowledgement. Two copies of this rule would mean a form that
 * warns about something the server allows, or worse, one that does not warn
 * about something it refuses.
 *
 * A مستأجر or شاغل بتسامح is somebody living there, so recording them ends the
 * vacancy. An owner is not (D2: a deed is not a statement of residence) — an
 * owner recorded on a شاغرة flat is the ordinary case, and the reason «تأكيد
 * الشغور» stopped being refused over owners. What an owner *says* about the flat
 * still can: «مشغولة من المالك» or «مؤجرة» on a unit confirmed empty is the same
 * contradiction arriving through the other field.
 */
export function contradictsVacancy(role: string, unitStatus?: string | null): boolean {
  if (role !== 'OWNER') return true;
  return unitStatus !== undefined && unitStatus !== null && unitStatus !== 'VACANT';
}

export const VACANCY_END_REASON = ['RECORDED_IN_ERROR', 'NO_LONGER_VACANT'] as const;
export const vacancyEndReasonSchema = arabicEnum(
  VACANCY_END_REASON,
  'يرجى تحديد سبب إلغاء تأكيد الشغور',
);
export type VacancyEndReason = z.infer<typeof vacancyEndReasonSchema>;

/**
 * Every reason an ended confirmation can carry: the two a person chooses
 * (`VACANCY_END_REASON`, the input), and `RENEWED` (0126), which only the server
 * writes — a flat confirmed empty again in a new calendar year ends last year's
 * confirmation, since one counts for its own year alone (BF-2A, D8). Read by the
 * views and the labels; never offered in «إلغاء التأكيد».
 */
export const RECORDED_VACANCY_END_REASON = [...VACANCY_END_REASON, 'RENEWED'] as const;
export type RecordedVacancyEndReason = (typeof RECORDED_VACANCY_END_REASON)[number];

/**
 * The one place the three taxonomies are allowed to meet.
 *
 * `StructureType` describes what stands on the parcel, `PropertyType` describes
 * the card a citizen files about it, and `UnitType` describes what is inside.
 * Every conversion between them goes through this table — hand-coding the
 * correspondence at a call site is how three vocabularies drift into
 * disagreeing, and the disagreement surfaces months later as a building that
 * cannot be filtered or a unit generator producing the wrong default.
 *
 * `propertyType` is what the legacy card would have called this structure,
 * which is what the backfill reads to decide which cards become buildings.
 * `defaultUnitType` is what a generated unit is unless the officer says
 * otherwise — a default, never a constraint: a ground-floor محل in a
 * residential block is entirely ordinary, and is set per unit.
 *
 * `LAND` is absent because land has nothing standing on it and never gets a
 * building; a land card stays a bare `PropertyEntry`.
 */
export const STRUCTURE_TYPE_MAP = {
  RESIDENTIAL_BUILDING: { propertyType: 'BUILDING', defaultUnitType: 'APARTMENT' },
  INDEPENDENT_HOUSE: { propertyType: 'HOUSE', defaultUnitType: 'INDEPENDENT_HOUSE' },
  COMMERCIAL_CENTER: { propertyType: 'BUILDING', defaultUnitType: 'SHOP' },
  WAREHOUSE_HANGAR: { propertyType: 'BUILDING', defaultUnitType: 'WAREHOUSE' },
  MIXED_USE: { propertyType: 'BUILDING', defaultUnitType: 'APARTMENT' },
  TENT_SHELTER: { propertyType: 'TENT', defaultUnitType: 'INDEPENDENT_HOUSE' },
  PUBLIC_INSTITUTION: { propertyType: 'BUILDING', defaultUnitType: 'OFFICE' },
} as const satisfies Record<
  StructureType,
  { propertyType: PropertyType; defaultUnitType: UnitType }
>;

/**
 * What a unit on this floor of this structure most likely is.
 *
 * `STRUCTURE_TYPE_MAP`'s `defaultUnitType` answers it for the building as a
 * whole, and below ground that answer is wrong nearly every time: what is under
 * a residential block is storage, parking and machine rooms, not flats. An
 * officer adding a قبو unit was handed «شقة» and had to correct it on every
 * single one — and a default nobody wants is a default that gets left in place.
 *
 * A suggestion, never a constraint: the select is still free, exactly as it is
 * above ground.
 */
export function defaultUnitTypeFor(structureType: StructureType, floor: number): UnitType {
  if (floor < 0) return 'WAREHOUSE';
  return STRUCTURE_TYPE_MAP[structureType].defaultUnitType;
}

/**
 * The structure a legacy property card describes, or null when it describes no
 * structure at all.
 *
 * `LAND` and `TENT` both return null, for different reasons arriving at the
 * same place: land has nothing standing on it, and a tent card is not a mapped
 * settlement — see `TENT_SHELTER` above. Anything backfilling or migrating
 * cards reads this rather than testing `propertyType` for itself.
 */
export function structureTypeForProperty(
  propertyType: string | null | undefined,
): StructureType | null {
  if (propertyType === 'BUILDING') return 'RESIDENTIAL_BUILDING';
  if (propertyType === 'HOUSE') return 'INDEPENDENT_HOUSE';
  return null;
}

/*
 * `REPORT_STATUS` / `reportStatusSchema` / `ReportStatus` were here.
 *
 * The review workflow they described — قيد الانتظار → قيد المراجعة → تم
 * التحقق → مقبول, with مرفوض and a correction round-trip — existed because
 * citizens filed their own طلبات and the municipality had to adjudicate them.
 * Records are now entered by staff directly, so there is nothing to
 * adjudicate: a row exists because a clerk put it there, which is the same
 * thing "مقبول" used to mean.
 *
 * The `ReportStatus` enum and the `registrations.status` column still exist in
 * the tenant schema, defaulted and unread — dropping them is a separate,
 * irreversible migration across every municipality's schema.
 */

export const STAFF_ROLE = [
  'SUPER_ADMIN',
  'AUDITOR',
  'FIELD_INSPECTOR',
  'COLLECTOR',
  'ACCOUNTANT',
  'ADMINISTRATIVE_OFFICER',
  /**
   * «مشاهد فقط» — the municipality leader's account (0067): reads the
   * dashboard, the reports, the register with its citizens' data, the census
   * and cases; writes nothing and does not export the register (decision,
   * 2026-10-05; the building census export is an open question).
   */
  'VIEWER',
] as const;
export const staffRoleSchema = arabicEnum(STAFF_ROLE, 'الصلاحية غير صالحة');
export type StaffRole = z.infer<typeof staffRoleSchema>;

/**
 * The roles that see every staff member's work in the collection worklists —
 * «يتطلب مراجعة» and «وحدات غير ممسوحة». Everyone else sees only their own:
 * the records they filed, the buildings they put on the census.
 *
 * The admins, plus the two roles whose job is to look across everyone's work
 * (AUDITOR reviews it, VIEWER reads it). A field inspector's queue is the
 * work in front of *them*; a colleague's open records are not theirs to finish.
 */
export const SEES_ALL_STAFF_WORK = [
  'SUPER_ADMIN',
  'ADMINISTRATIVE_OFFICER',
  'AUDITOR',
  'VIEWER',
] as const satisfies readonly StaffRole[];

/** Whether this role sees every staff member's worklist, not only its own. */
export function seesAllStaffWork(role: string | null | undefined): boolean {
  return role != null && (SEES_ALL_STAFF_WORK as readonly string[]).includes(role);
}

const DOCUMENT_TYPE = [
  'IDENTITY',
  'OWNERSHIP_PROOF',
  'RENTAL_CONTRACT',
  'RESIDENCY_PROOF',
  'EXTRA_PHOTO',
] as const;
export const documentTypeSchema = arabicEnum(DOCUMENT_TYPE, 'نوع المستند غير صالح');
export type DocumentType = z.infer<typeof documentTypeSchema>;

export const BLOOD_TYPE = [
  'A_POSITIVE',
  'A_NEGATIVE',
  'B_POSITIVE',
  'B_NEGATIVE',
  'AB_POSITIVE',
  'AB_NEGATIVE',
  'O_POSITIVE',
  'O_NEGATIVE',
] as const;
export const bloodTypeSchema = arabicEnum(BLOOD_TYPE, 'فئة الدم مطلوبة');
export type BloodType = z.infer<typeof bloodTypeSchema>;

/**
 * Old debts, «متأخرات سنوات سابقة» (migrations 0107/0108, docs/old-debts-plan.md).
 * Each mirrors the Prisma enum of the same name.
 */

/** An import: DRAFT → SUBMITTED → APPROVED; SUBMITTED → DRAFT when returned; DRAFT or SUBMITTED → DISCARDED. */
const ARREARS_BATCH_STATUS = ['DRAFT', 'SUBMITTED', 'APPROVED', 'DISCARDED'] as const;
export const arrearsBatchStatusSchema = arabicEnum(ARREARS_BATCH_STATUS, 'اختر حالة الدفعة');
export type ArrearsBatchStatus = z.infer<typeof arrearsBatchStatusSchema>;

/** The principal of a year's fee, or the penalty the old books charged on it (never one the system adds). */
export const ARREARS_COMPONENT = ['PRINCIPAL', 'PENALTY'] as const;
export const arrearsComponentSchema = arabicEnum(ARREARS_COMPONENT, 'اختر أصلاً أو غرامة');
export type ArrearsComponent = z.infer<typeof arrearsComponentSchema>;

/** KEEP, or DROP with a reason: prescription, war damage, the accountant's call. */
const ARREARS_LINE_DECISION = ['KEEP', 'DROP'] as const;
export const arrearsLineDecisionSchema = arabicEnum(ARREARS_LINE_DECISION, 'اختر الإبقاء أو الإسقاط');
export type ArrearsLineDecision = z.infer<typeof arrearsLineDecisionSchema>;

// ─────────────  The System Admin console (registry 0002; docs/platform-admin-plan.md §3.3)  ─────────────
//
// These four are Postgres enums in the registry (`TenantProvisioningStatus`, `SubscriptionPaymentModel`,
// `SubscriptionCycle`, `SubscriptionEntryKind`), so adding a value is a registry migration of its own and
// never one that uses it. Nothing but the platform-enum drift spec compares these lists with the generated
// client's, as nothing compares the tenant ones: it fails when either side changes alone.

/** Where a municipality's set-up stands: the provisioning job's state. */
export const TENANT_PROVISIONING_STATUS = ['PENDING', 'PROVISIONING', 'READY', 'FAILED'] as const;
export const tenantProvisioningStatusSchema = arabicEnum(TENANT_PROVISIONING_STATUS, 'حالة التجهيز غير صالحة');
export type TenantProvisioningStatus = z.infer<typeof tenantProvisioningStatusSchema>;

/** What a municipality pays (decided 2026-12-04): a setup fee and a recurring amount, either alone. */
export const SUBSCRIPTION_PAYMENT_MODEL = ['SETUP_AND_RECURRING', 'RECURRING_ONLY', 'SETUP_ONLY'] as const;
export const subscriptionPaymentModelSchema = arabicEnum(SUBSCRIPTION_PAYMENT_MODEL, 'نموذج الدفع غير صالح');
export type SubscriptionPaymentModel = z.infer<typeof subscriptionPaymentModelSchema>;

/** How often the recurring amount falls due. */
export const SUBSCRIPTION_CYCLE = ['MONTHLY', 'QUARTERLY', 'ANNUAL'] as const;
export const subscriptionCycleSchema = arabicEnum(SUBSCRIPTION_CYCLE, 'دورة الاشتراك غير صالحة');
export type SubscriptionCycle = z.infer<typeof subscriptionCycleSchema>;

/** A ledger entry is a payment or the reversal of one; an entry is never edited or deleted. */
export const SUBSCRIPTION_ENTRY_KIND = ['PAYMENT', 'REVERSAL'] as const;
export const subscriptionEntryKindSchema = arabicEnum(SUBSCRIPTION_ENTRY_KIND, 'نوع القيد غير صالح');
export type SubscriptionEntryKind = z.infer<typeof subscriptionEntryKindSchema>;

/**
 * How a subscription payment arrived (decided 2026-12-04: cash and Whish). Text in the registry under the
 * shape `^[A-Z][A-Z_]{1,31}$`, not an enum there, so another method is a line here and no migration.
 */
export const SUBSCRIPTION_PAYMENT_METHOD = ['CASH', 'WHISH'] as const;
export const subscriptionPaymentMethodSchema = arabicEnum(SUBSCRIPTION_PAYMENT_METHOD, 'طريقة الدفع غير صالحة');
export type SubscriptionPaymentMethod = z.infer<typeof subscriptionPaymentMethodSchema>;
