import { z } from 'zod';
import { typeError } from './type-error';
import {
  contactDetailsSchema,
  estatePersonalSchema,
  institutionPersonalSchema,
  nonPersonContactSchema,
  partialEstatePersonalSchema,
  partialInstitutionPersonalSchema,
  partialNonPersonContactSchema,
  nonResidentOwnerContactSchema,
  nonResidentOwnerPersonalSchema,
  partialContactDetailsSchema,
  partialNonResidentOwnerContactSchema,
  partialNonResidentOwnerPersonalSchema,
  partialPersonalDetailsSchema,
  personalDetailsSchema,
} from './citizen.schema';
import {
  partialPropertyEntrySchema,
  propertyEntriesSchema,
  propertyEntrySchema,
  PROPERTY_FIELD_MAP,
} from './property.schema';
import {
  fieldFlagsSchema,
  flaggedPaths,
  isFlaggablePath,
  isUnestablished,
  issuePath,
  withoutFlagged,
  type FieldFlag,
} from './field-flag.schema';
import { optionalInternationalPhone, uuid } from './primitives';
import {
  citizenResidenceSchema,
  isOwnerRecord,
  isNonPersonRecord,
  isDwellingUnitType,
  NON_OWNER_OCCUPANCY,
  type CitizenResidence,
} from './enums';

/**
 * Staff-entered registrations — the same submission a citizen used to file
 * themselves, minus the two parts that only make sense when the citizen is the
 * one typing.
 *
 * `documentSlots` is gone because a clerk entering a claim from paper has no
 * browser `File` objects to attach, and `declarationAccepted` is gone because a
 * checkbox a clerk ticks on someone else's behalf is not an الإقرار — the
 * legal act belongs to the person whose data it is, and recording a staff tick
 * as though it were theirs would be worse than not recording one at all.
 *
 * Everything else is deliberately the *same schema object* the public wizard
 * validated against, not a parallel copy: the taxonomy rules (a tenant needs
 * units, a plot needs a land type, a tenant occupancy needs a landlord) are the
 * municipality's rules about property, not about who is holding the keyboard.
 */

/**
 * خيمة is only available to a لاجئ.
 *
 * Spans `personal` and `properties`, so — exactly as in
 * `submitRegistrationSchema` — it can only be checked at the top level where
 * both are in hand. Shared between create and update rather than written twice.
 */
function assertTentOnlyForRefugees(
  data: { personal: { residentStatus: string }; properties: Array<{ propertyType: string }> },
  ctx: z.RefinementCtx,
): void {
  if (data.personal.residentStatus === 'REFUGEE') return;

  data.properties.forEach((property, index) => {
    if (property.propertyType === 'TENT') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['properties', index, 'propertyType'],
        message: 'الخيمة متاحة لصفة الإقامة «لاجئ» فقط',
      });
    }
  });
}

/** A staff member filing a new citizen and their first registration. */
export const adminCreateCitizenSchema = z
  .object({
    personal: personalDetailsSchema,
    contact: contactDetailsSchema,
    properties: propertyEntriesSchema,
  })
  .superRefine(assertTentOnlyForRefugees);

/**
 * A property card that may already exist.
 *
 * `id` present means "this is the row you already have, changed"; absent means
 * "this is new". An id the citizen's registration does not own is rejected
 * server-side rather than silently adopted — see `CitizensService.update`.
 */
export const identifiedPropertyEntrySchema = z.intersection(
  propertyEntrySchema,
  z.object({ id: uuid.optional() }),
);

/**
 * A staff member correcting a citizen already on file.
 *
 * The whole record is sent, not a patch: the admin form is a single page
 * showing every field at once, so "what is on screen" and "what should be
 * stored" are the same thing — and a diff computed in the browser is one more
 * place for the two to disagree.
 */
export const adminUpdateCitizenSchema = z
  .object({
    personal: personalDetailsSchema,
    contact: contactDetailsSchema,
    properties: z
      .array(identifiedPropertyEntrySchema)
      .max(25, 'عدد العقارات كبير جداً — يرجى مراجعة البلدية'),
  })
  .superRefine(assertTentOnlyForRefugees);

// ───────────────  Submissions carrying «غير مؤكَّد» flags  ───────────────

/**
 * The wire shape of a staff submission that may leave fields unestablished.
 *
 * The two schemas above are unchanged and are still the only statement of what
 * a *complete* record looks like. What is new is who may decide that an
 * incomplete one is nonetheless worth storing: a field officer, one field at a
 * time, with a written reason attached to each.
 *
 * The mechanism is subtractive rather than a second, gentler rulebook. A
 * submission is validated by the strict schemas, in full; it is accepted when
 * **every complaint they raise lands on a field the officer flagged**. Nothing
 * is relaxed, no rule is restated in a weaker form, and a rule added to
 * `personalDetailsSchema` tomorrow applies to flagged submissions the same day.
 * All a flag can do is excuse one named field — never a neighbouring one,
 * never a whole section, and never one of `NON_FLAGGABLE_FIELDS`.
 *
 * The sections arrive as opaque records because they cannot be parsed by the
 * strict schemas before the flags are known: which field is excused is what
 * decides whether the parse should have failed at all.
 */
const rawSection = z.record(z.string(), z.unknown());

/**
 * A personal or contact section with its `null` values read as absent.
 *
 * The edit form is filled from the stored record, and a column nobody ever
 * filled comes back as `null` — WhatsApp on a record whose «واتساب على الرقم
 * نفسه» was ticked, a local contact never given. Sent back unchanged, that
 * `null` reached `z.string().optional()`, which takes a string or nothing, and
 * the save failed on «Expected string, received null» against a field the
 * officer had not touched.
 *
 * `null` already means "nothing entered" to every pass here (`isAbsent`), and an
 * absent field is stored as NULL (`citizenColumnsForEdit`), so reading it as
 * absent changes no stored value. Top level only, and only these two sections:
 * a property card's `landlordCitizenId: null` is an answer, not a blank.
 */
const personSection = rawSection.transform((section) =>
  Object.fromEntries(Object.entries(section).filter(([, value]) => value !== null)),
);

/**
 * A card's fields, minus everything its نوع العقار does not have.
 *
 * The strict branch schemas already do this — `z.object` drops keys it does
 * not declare — so an out-of-branch leftover (a `side` still sitting on a card
 * switched from منزل to أرض) passes validation and is discarded. The partial
 * shape has no branches and would therefore *validate* that leftover, and a
 * long-irrelevant value could fail a card the strict pass had already cleared.
 * Filtering to the branch's own fields first is what keeps the two agreeing.
 */
function branchFieldsOnly(card: Record<string, unknown>): Record<string, unknown> {
  const branch = PROPERTY_FIELD_MAP[card.propertyType as keyof typeof PROPERTY_FIELD_MAP] ?? [];

  const keep = new Set<string>([
    'occupancyType',
    'propertyType',
    // أسهم are a share of ownership; a tenant's or free occupant's plot has none.
    ...branch.filter((field) => field !== 'shares' || card.occupancyType === 'OWNER'),
    /*
      Two fields gated on the *occupancy* axis, which `PROPERTY_FIELD_MAP` —
      keyed by property type — has no way to describe. Both are listed here for
      the same reason and neither is a special case of the other: the landlord
      block exists only for someone occupying another person's property, and
      حالة الوحدة exists only for the owner, who is the only person who can
      say a unit is empty. Omitting either from this set would not reject it;
      it would silently drop it on the way to `partialPropertyEntrySchema`,
      which is the quieter and worse failure.
    */
    ...((NON_OWNER_OCCUPANCY as readonly string[]).includes(card.occupancyType as string)
      ? [
          'landlordName',
          'landlordPhone',
          /*
            «نعم، هو المالك» — the officer's answer, riding with the card.

            Kept on the same axis as the two fields above it, and dropped on an
            OWNER card for a reason stronger than tidiness: `confirm` refuses an
            OWNER card outright, so an answer surviving here could only ever
            produce a logged failure on a card that has no landlord to identify.
          */
          'landlordCitizenId',
        ]
      : []),
    ...(card.occupancyType === 'OWNER' ? ['unitStatus'] : []),
    /*
      The census link, on the two types that can stand on a structure.

      Not in `PROPERTY_FIELD_MAP` on purpose: that map says which fields a card
      *renders and requires*, and `buildingId` is neither — it is a reference
      the picker sets and the officer never types. Listing it there would put a
      phantom field into the form's own branch logic and into `askableFields`.
      Kept here for the same reason `landlordName` is: omitting it would not
      reject it, it would silently drop it, which is the quieter failure.
    */
    ...(card.propertyType === 'BUILDING' || card.propertyType === 'HOUSE'
      ? ['buildingId']
      : []),
    /*
      A منزل's type from «أنواع الوحدات» (0128, BF-23), for the reason
      `buildingId` is here: a reference the picker sets, never a field the card
      requires. A مبنى's types ride on its lines.
    */
    ...(card.propertyType === 'HOUSE' ? ['unitTypeId'] : []),
  ]);

  return Object.fromEntries(Object.entries(card).filter(([key]) => keep.has(key)));
}

/**
 * Why a saved card is being removed on the edit form.
 *
 * «سُجِّل بالخطأ» — it was never true, so the flats it claimed close as
 * `RECORDED_IN_ERROR` and drop out of their history. «بيع أو نقل ملكية» — an
 * owner who held it and no longer does, closing on the day it happened. A tenant
 * who left is not asked here: the form sends them to «إنهاء الإيجار», which
 * keeps the card as history.
 */
const CARD_REMOVAL_REASON = ['RECORDED_IN_ERROR', 'OWNERSHIP_TRANSFERRED'] as const;
export type CardRemovalReason = (typeof CARD_REMOVAL_REASON)[number];

export const cardRemovalSchema = z.object({
  propertyId: uuid,
  reason: z.enum(CARD_REMOVAL_REASON, { error: 'سبب الحذف غير صالح' }),
  endedAt: z.coerce
    .date(typeError({ invalid: 'التاريخ غير صالح' }))
    // Judged at parse time — a bound computed at module load goes stale.
    .refine((value) => value.getTime() <= Date.now() + 60_000, 'التاريخ في المستقبل')
    .optional(),
});
type CardRemoval = z.infer<typeof cardRemovalSchema>;

interface SubmissionInput {
  residence: CitizenResidence;
  personal: Record<string, unknown>;
  contact: Record<string, unknown>;
  properties: Array<Record<string, unknown>>;
  flags: FieldFlag[];
  blanketFlagReason?: string;
  notes?: string;
  clientSubmissionId?: string;
  reviewDuplicates?: boolean;
  /** See `submissionEnvelope.unitStatusAsked`. */
  unitStatusAsked?: boolean;
  duplicateReview?: DuplicateReviewAnswer;
  expectedVersion?: string;
  removals?: CardRemoval[];
  changeReason?: string;
  movedOn?: Date;
}

/**
 * The most flags one record may end up carrying once the blanket reason has
 * filled in the gaps.
 *
 * Three times the hand-flagged ceiling, and it has to be: the point of a
 * blanket reason is the record an officer could barely start, and «الأسرة
 * غائبة والجيران لا يعرفون» legitimately accounts for thirty fields across
 * three property cards. The ceiling still exists for the same reason the
 * smaller one does — past it the record has stopped being a registration with
 * gaps and become a blank form with an excuse attached, which is a conversation
 * to have with the officer rather than a row to store.
 */
const MAX_FLAGS_WITH_BLANKET_REASON = 120;

/** The value at a dot-path, so an auto-flag can tell absent from merely wrong. */
function valueAt(input: SubmissionInput, path: string): unknown {
  const [head, ...rest] = path.split('.');
  let cursor: unknown =
    head === 'personal' ? input.personal : head === 'contact' ? input.contact : input.properties;

  for (const segment of rest) {
    if (cursor === null || typeof cursor !== 'object') return undefined;
    cursor = (cursor as Record<string, unknown>)[segment];
  }
  return cursor;
}

/** Nothing was entered here — as against something wrong having been. */
function isAbsent(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && !value.trim());
}

/**
 * The strict and the shaping schema for each section, by نوع الملف.
 *
 * One switch, read by every pass below, so a household file and a non-resident record
 * can never be validated by one rulebook and shaped by the other — that mismatch
 * would store fields a strict pass never looked at.
 */
function sectionSchemas(residence: CitizenResidence) {
  switch (residence) {
    case 'NON_RESIDENT_OWNER':
      return {
        personal: nonResidentOwnerPersonalSchema,
        contact: nonResidentOwnerContactSchema,
        partialPersonal: partialNonResidentOwnerPersonalSchema,
        partialContact: partialNonResidentOwnerContactSchema,
      };
    // «تركة» and «جهة أو وقف» (0076): a name, and a representative if there is one.
    case 'ESTATE':
      return {
        personal: estatePersonalSchema,
        contact: nonPersonContactSchema,
        partialPersonal: partialEstatePersonalSchema,
        partialContact: partialNonPersonContactSchema,
      };
    case 'INSTITUTION':
      return {
        personal: institutionPersonalSchema,
        contact: nonPersonContactSchema,
        partialPersonal: partialInstitutionPersonalSchema,
        partialContact: partialNonPersonContactSchema,
      };
    default:
      return {
        personal: personalDetailsSchema,
        contact: contactDetailsSchema,
        partialPersonal: partialPersonalDetailsSchema,
        partialContact: partialContactDetailsSchema,
      };
  }
}

/** Every path the strict schemas complain about, given what is already excused. */
function strictIssuePaths(input: SubmissionInput, excused: ReadonlySet<string>): string[] {
  const paths: string[] = [];
  const schemas = sectionSchemas(input.residence);

  const collect = (prefix: string, result: z.ZodSafeParseResult<unknown>) => {
    if (result.success) return;
    for (const issue of result.error.issues) paths.push(issuePath(prefix, issue.path));
  };

  collect(
    'personal',
    schemas.personal.safeParse(withoutFlagged(input.personal, 'personal', excused)),
  );
  collect(
    'contact',
    schemas.contact.safeParse(withoutFlagged(input.contact, 'contact', excused)),
  );
  for (const issue of householdPhoneIssues(input)) {
    if (!excused.has(issue.path)) paths.push(issue.path);
  }
  input.properties.forEach((card, index) => {
    const prefix = `properties.${index}`;
    collect(prefix, propertyEntrySchema.safeParse(withoutFlagged(card, prefix, excused)));
    if (input.unitStatusAsked) {
      for (const path of ownerUnitStatusIssues(card, prefix)) {
        if (excused.has(path) || (excused.has(`${prefix}.units`) && path.startsWith(`${prefix}.units.`))) continue;
        paths.push(path);
      }
    }
  });

  return paths;
}

/**
 * «سبب عام لنقص البيانات» — the officer's one reason, spread across the fields
 * it actually accounts for.
 *
 * D12, and the emphasis is the whole of it: the blanket reason **fills in**
 * per-field flags as a default, it does not replace them. One sentence attached
 * to a record with thirty holes in it leaves the reviewer nothing actionable —
 * they cannot tell which thirty. Thirty flags each carrying that sentence say
 * exactly which fields are missing *and* why, and each stays individually
 * overridable by an officer who has a better reason for one of them.
 *
 * Two limits on what it may cover, and both are load-bearing:
 *
 *  - **Only flaggable paths.** `isFlaggablePath` already refuses the name and
 *    the three discriminators, so a blanket reason cannot register a person
 *    with no surname, or a property card whose type nobody chose. A record that
 *    could not answer those is not a record with gaps; it is not a record.
 *
 *  - **Only fields that are actually empty.** A value that *was* entered and is
 *    invalid — a malformed phone number, an area of "abc" — is a typo to
 *    correct, not missing data to excuse. Auto-flagging it would blank what the
 *    officer typed and hide the mistake behind a reason that does not describe
 *    it. Those still fail, and the officer fixes them.
 */
function autoFlags(input: SubmissionInput, explicit: ReadonlySet<string>): FieldFlag[] {
  const reason = input.blanketFlagReason?.trim();
  if (!reason) return [];

  const flags: FieldFlag[] = [];
  const seen = new Set<string>();

  for (const path of strictIssuePaths(input, explicit)) {
    if (explicit.has(path) || seen.has(path)) continue;
    if (!isFlaggablePath(path)) continue;
    if (!isAbsent(valueAt(input, path))) continue;

    seen.add(path);
    flags.push({ path, reason, kind: 'UNESTABLISHED' });
  }

  return flags;
}

/**
 * Every flag this submission carries — the officer's own, plus whatever the
 * blanket reason filled in.
 *
 * Recomputed rather than passed along, and computed identically by
 * `unexcusedIssues` and `shapeSubmission`, because Zod's `superRefine` has no
 * way to hand a value to the `transform` that follows it. Both passes see the
 * same input and the function is pure, so they cannot disagree.
 */
function allFlags(input: SubmissionInput): FieldFlag[] {
  /*
    «لا يملك رقم هاتف» is the complete answer to the phone. A «غير مؤكَّد» flag
    on the phone or WhatsApp sent beside it — a stale draft, a non-form client —
    would park a finished file in «يتطلب مراجعة» over a number the person does
    not have, so it is dropped here, before any pass reads the flags.
  */
  const own =
    !isOwnerRecord(input.residence) && input.contact?.hasNoPhone === true
      ? input.flags.filter((flag) => !(PHONE_PATHS as readonly string[]).includes(flag.path))
      : input.flags;
  const explicit = flaggedPaths(own);
  const auto = autoFlags({ ...input, flags: own }, explicit);
  return [...own, ...auto, ...unasked(input, new Set([...explicit, ...auto.map((flag) => flag.path)]))];
}

const UNIT_STATUS_NOT_ASKED =
  'لم يُسأل عن حالة الوحدة — أُرسل السجل من نسخة سابقة من النموذج أو من طابور الإرسال قبل أن تصبح إلزامية';

/**
 * A payload from a form that never asked «حالة الوحدة» — an older build, or a
 * record queued on a phone before the requirement shipped and delivered hours
 * later with nobody at the screen. Refusing it would park a household's record
 * as blocked over a question its officer was never shown. So each missing
 * answer is flagged «غير مؤكَّد» with a reason that says exactly that, and the
 * record lands in «يتطلب مراجعة», where the answer can be supplied.
 *
 * The current form marks every submission `unitStatusAsked` (it enforces the
 * requirement on screen before sending), so this never excuses a form that
 * asked.
 */
function unasked(input: SubmissionInput, excused: ReadonlySet<string>): FieldFlag[] {
  if (input.unitStatusAsked) return [];
  return input.properties.flatMap((card, index) => {
    const prefix = `properties.${index}`;
    return ownerUnitStatusIssues(card, prefix)
      .filter((path) => !excused.has(path) && !(excused.has(`${prefix}.units`) && path.startsWith(`${prefix}.units.`)))
      .map((path) => ({ path, reason: UNIT_STATUS_NOT_ASKED, kind: 'UNESTABLISHED' as const }));
  });
}

/**
 * What a non-resident's card may say — «غير مقيم في البلدة».
 *
 * A person who lives outside the town may **own** anything here, and may
 * **rent or occupy only what nobody lives in**: a محل، مكتب، عيادة، مستودع, or a
 * plot of أرض. Both halves follow from one fact — they do not live here:
 *
 *  - a مستأجر or شاغل بتسامح of a شقة or منزل *lives in it*, so they are a
 *    household in the town and belong on a household file (and in the
 *    population it counts). If they rent it and do not live in it, the unit is
 *    being used as an office or a store, and its type is what is wrong — which
 *    also changes the rental-value rate (Law 60/1988, Art. 12);
 *  - an owner of a dwelling cannot answer «مشغولة من المالك» for the same
 *    reason. The true answers for a home its owner visits are «مسكن موسمي»,
 *    «شاغرة», or who else is in it.
 *
 * A خيمة is refused elsewhere (it is for a لاجئ, and this record asks no صفة
 * الإقامة). Returned as issues rather than reported directly so each lands on
 * the field that has to change: نوع الإشغال (not flaggable), a unit's نوع الوحدة,
 * or حالة الوحدة.
 *
 * A unit whose type is unknown — its row flagged, or the whole unit list
 * flagged — cannot be shown to be something nobody lives in, so a non-owner
 * card needs at least one unit and every unit's type. That is not a dead end:
 * the officer at a shop can see it is a shop.
 */
export function nonResidentCardIssues(
  card: Record<string, unknown>,
  flagged: ReadonlySet<string>,
  prefix: string,
  /**
   * Which owner record this is (0076). An estate owns and nothing else; an
   * institution, like a non-resident, may also rent or run premises nobody
   * lives in. None of the three lives in a dwelling.
   */
  residence: CitizenResidence = 'NON_RESIDENT_OWNER',
): NonResidentCardIssue[] {
  const issues: NonResidentCardIssue[] = [];
  const owner = card.occupancyType === 'OWNER';
  const units = Array.isArray(card.units) ? (card.units as Array<Record<string, unknown>>) : [];
  const notLivingThere = OWNER_NOT_LIVING_THERE_BY_RECORD[residence] ?? OWNER_NOT_LIVING_THERE;
  /*
    «مشغولة من المالك» for every owner record; and «مسكن موسمي» for an estate
    or an institution, neither of which comes back for a season — a family that
    does is «مشغولة بتسامح», and pays the occupancy fee itself. («مسكن موسمي»
    is billed to the owner while away, so on either it would bill the heirs or
    the body the occupancy fee.)
  */
  const livesThere = (status: unknown) =>
    status === 'OWNER_OCCUPIED' || (isNonPersonRecord(residence) && status === 'SEASONAL');

  if (owner) {
    if (card.propertyType === 'HOUSE' && livesThere(card.unitStatus)) {
      issues.push({ path: ['unitStatus'], message: notLivingThere, code: 'OWNER_LIVES_THERE' });
    }
    if (card.propertyType === 'BUILDING') {
      units.forEach((unit, unitIndex) => {
        if (isDwellingUnitType(unit.unitType as string) && livesThere(unit.unitStatus)) {
          issues.push({ path: ['units', unitIndex, 'unitStatus'], message: notLivingThere, code: 'OWNER_LIVES_THERE' });
        }
      });
    }
    return issues;
  }

  if (card.occupancyType === undefined) return issues;

  /*
    An estate rents nothing and occupies nothing: the person in the flat — the
    widow, a tenant — is filed in their own name, which is how the occupancy fee
    reaches someone who can pay it (decision of 2026-10-07).
  */
  if (residence === 'ESTATE') {
    issues.push({ path: ['occupancyType'], message: ESTATE_OWNS_ONLY, code: 'ESTATE_OWNS_ONLY' });
    return issues;
  }

  switch (card.propertyType) {
    case 'LAND':
      return issues;
    case 'BUILDING': {
      if (units.length === 0 || flagged.has(`${prefix}.units`)) {
        issues.push({ path: ['occupancyType'], message: NON_RESIDENT_NEEDS_UNIT_TYPE, code: 'NEEDS_UNIT_TYPE' });
        return issues;
      }
      units.forEach((unit, unitIndex) => {
        if (unit.unitType === undefined || unit.unitType === null || unit.unitType === '') {
          issues.push({ path: ['units', unitIndex, 'unitType'], message: NON_RESIDENT_NEEDS_UNIT_TYPE, code: 'NEEDS_UNIT_TYPE' });
        } else if (isDwellingUnitType(unit.unitType as string)) {
          issues.push({ path: ['units', unitIndex, 'unitType'], message: NON_RESIDENT_DWELLING, code: 'DWELLING' });
        }
      });
      return issues;
    }
    default:
      // A منزل is a dwelling, and a خيمة is somewhere somebody lives.
      issues.push({ path: ['occupancyType'], message: NON_RESIDENT_DWELLING, code: 'DWELLING' });
      return issues;
  }
}

/**
 * Why a card does not fit a non-resident record — and so what «تغيير الإقامة»
 * has to settle before a household can become one:
 *
 *  - `DWELLING`: they rent or occupy somewhere people live. Moving away ends
 *    that tenancy.
 *  - `NEEDS_UNIT_TYPE`: what they rent is not known to be somewhere nobody lives.
 *  - `OWNER_LIVES_THERE`: a home they own is marked as the one they live in.
 */
type NonResidentCardIssueCode = 'DWELLING' | 'NEEDS_UNIT_TYPE' | 'OWNER_LIVES_THERE' | 'ESTATE_OWNS_ONLY';

interface NonResidentCardIssue {
  path: Array<string | number>;
  message: string;
  code: NonResidentCardIssueCode;
}

const NON_RESIDENT_DWELLING =
  'غير المقيم يستأجر أو يشغل ما لا يُسكن فقط (محل، مكتب، عيادة، مستودع، أرض). من يستأجر مسكناً ويسكنه يُسجَّل بملف أسرة، ومن يستعمله لغير السكن تُصحَّح نوع وحدته';
const NON_RESIDENT_NEEDS_UNIT_TYPE =
  'حدِّد نوع الوحدة — غير المقيم يُسجَّل مستأجراً أو شاغلاً لوحدة غير سكنية فقط';
const OWNER_NOT_LIVING_THERE =
  'غير المقيم لا يسكن هذه الوحدة — اختر «مسكن موسمي» إن كان يحضر في مواسم، أو «شاغرة»، أو حالة من يشغلها';
/** The same refusal, worded for the estate and the institution (0076). */
const OWNER_NOT_LIVING_THERE_BY_RECORD: Partial<Record<CitizenResidence, string>> = {
  ESTATE:
    'المرحوم لا يسكن الوحدة — إن كانت عائلته تسكنها فاختر «مشغولة بتسامح» وسجّل الأرملة أو أحد الأولاد بملف أسرة، وإلا فاختر «مؤجرة» أو «شاغرة»',
  INSTITUTION: 'الجهة لا تسكن مسكناً — اختر حالة من يشغله («مؤجرة»، «مشغولة بتسامح») أو «شاغرة»',
};
const ESTATE_OWNS_ONLY =
  'التركة تملك فقط — من يستأجر الوحدة أو يسكنها يُسجَّل بملفه هو (الأرملة أو المستأجر)، وتُربط بطاقته بالتركة مالكاً';

const UNIT_STATUS_REQUIRED = 'حالة الوحدة مطلوبة — اختر من يشغلها';

/** `properties.0.units.2.unitStatus` → the path Zod expects, numbers as numbers. */
const pathSegment = (part: string): string | number => (/^\d+$/.test(part) ? Number(part) : part);

/**
 * «حالة الوحدة», required of an owner on what this submission adds — a new
 * منزل card, and each new flat of a مبنى (the user's decision, 2026-09-30).
 *
 * Officers were leaving it blank, or accepting whatever the previous flat said,
 * and a blank or copied answer decides who pays the occupancy fee. So a card or
 * a flat entered now must say who lives there — or be flagged «غير مؤكَّد» with
 * a reason, individually or by «حفظ سريع»'s blanket reason, like any field.
 *
 * **Only what is new.** A card or a flat already on the file carries an `id`,
 * and one filed before this rule may have no answer. Requiring it there would
 * refuse an officer's unrelated correction — a phone number on the profile
 * re-submits the whole record — until they answered a question they did not
 * come to answer. Those old gaps are the quality scan's to surface, not a lock
 * on the file. A tenant or شاغل بتسامح is never asked: their capacity is the
 * answer. أرض keeps it optional.
 *
 * Read from the raw submission rather than inside the card schema, because the
 * card schema strips `id` — and the CSV import, which shares that schema,
 * carries no «غير مؤكَّد» flags to answer a requirement with.
 */
function ownerUnitStatusIssues(card: unknown, prefix: string): string[] {
  if (!card || typeof card !== 'object') return [];
  const raw = card as {
    id?: unknown;
    occupancyType?: unknown;
    propertyType?: unknown;
    unitStatus?: unknown;
    units?: unknown;
  };
  if (raw.occupancyType !== 'OWNER') return [];
  const blank = (value: unknown) => value === undefined || value === null || value === '';
  const isNew = (row: { id?: unknown }) => typeof row.id !== 'string' || row.id.length === 0;

  if (raw.propertyType === 'HOUSE') {
    return isNew(raw) && blank(raw.unitStatus) ? [`${prefix}.unitStatus`] : [];
  }
  if (raw.propertyType === 'BUILDING' && Array.isArray(raw.units)) {
    return raw.units.flatMap((unit, index) => {
      const row = (unit ?? {}) as { id?: unknown; unitStatus?: unknown };
      return isNew(row) && blank(row.unitStatus) ? [`${prefix}.units.${index}.unitStatus`] : [];
    });
  }
  return [];
}

/**
 * «رقم الهاتف مطلوب» / «رقم الواتساب مطلوب» for a household file, checked on
 * the raw submission.
 *
 * The contact schema waives `phone` for «لا يملك رقم هاتف», so the requirement
 * lives in its refinement — and a zod refinement behind a transform runs only
 * once the *rest* of the section is valid. An officer who flagged «الحالة
 * الاجتماعية», or used «حفظ سريع», and left the phone blank without ticking the
 * box had the record accepted with no phone, no flag and no answer: the state
 * docs/database.md says cannot exist. Checked here, on what was sent, the
 * requirement stands whatever else in the section is missing. The refinement
 * stays for the direct users of `contactDetailsSchema`.
 *
 * A non-resident's contact section has its own required phone, a plain field
 * the strict schema already reports.
 */
const PHONE_PATHS = ['contact.phone', 'contact.whatsapp'] as const;

function householdPhoneIssues(input: SubmissionInput): Array<{ path: string; message: string }> {
  if (isOwnerRecord(input.residence)) return [];
  const contact = input.contact ?? {};
  if (contact.hasNoPhone === true) return [];
  const issues: Array<{ path: string; message: string }> = [];
  if (isAbsent(contact.phone)) issues.push({ path: 'contact.phone', message: 'رقم الهاتف مطلوب' });
  if (contact.whatsappSameAsPhone === false && isAbsent(contact.whatsapp)) {
    issues.push({ path: 'contact.whatsapp', message: 'رقم الواتساب مطلوب' });
  }
  /*
    «رقم للتواصل» is somebody else's number. Compared normalised, so «03 123456»
    and «+9613123456» are the same number; the CHECK in 0072 holds the table to
    it, and this keeps a save from reaching that CHECK as a 500.
  */
  const own = optionalInternationalPhone.safeParse(contact.phone);
  const relative = optionalInternationalPhone.safeParse(contact.contactPhone);
  if (own.success && relative.success && own.data && relative.data && own.data === relative.data) {
    issues.push({
      path: 'contact.contactPhone',
      message: 'رقم للتواصل هو رقم المواطن نفسه — اتركه فارغاً أو أدخل رقم أحد أقاربه',
    });
  }
  return issues;
}

/** Every issue the strict schemas raise that no flag accounts for. */
function unexcusedIssues(input: SubmissionInput, ctx: z.RefinementCtx): void {
  const flags = allFlags(input);
  const paths = flaggedPaths(flags);

  if (flags.length > MAX_FLAGS_WITH_BLANKET_REASON) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['blanketFlagReason'],
      message: 'عدد الحقول غير المؤكَّدة كبير جداً — يرجى استكمال البيانات',
    });
    return;
  }

  const reported = new Set<string>();
  const report = (prefix: string, result: z.ZodSafeParseResult<unknown>) => {
    if (result.success) return;
    for (const issue of result.error.issues) {
      const path = issuePath(prefix, issue.path);
      if (paths.has(path)) continue;
      reported.add(path);
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...prefix.split('.'), ...issue.path],
        message: issue.message,
      });
    }
  };

  const schemas = sectionSchemas(input.residence);

  report(
    'personal',
    schemas.personal.safeParse(withoutFlagged(input.personal, 'personal', paths)),
  );
  report('contact', schemas.contact.safeParse(withoutFlagged(input.contact, 'contact', paths)));
  for (const issue of householdPhoneIssues(input)) {
    if (paths.has(issue.path) || reported.has(issue.path)) continue;
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: issue.path.split('.'), message: issue.message });
  }

  input.properties.forEach((card, index) => {
    const prefix = `properties.${index}`;
    report(prefix, propertyEntrySchema.safeParse(withoutFlagged(card, prefix, paths)));
    // Only of a form that asked — see `unasked` for a payload that did not.
    if (!input.unitStatusAsked) return;
    for (const path of ownerUnitStatusIssues(card, prefix)) {
      if (paths.has(path) || (paths.has(`${prefix}.units`) && path.startsWith(`${prefix}.units.`))) continue;
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: path.split('.').map(pathSegment), message: UNIT_STATUS_REQUIRED });
    }
  });

  if (isOwnerRecord(input.residence)) {
    input.properties.forEach((card, index) => {
      for (const issue of nonResidentCardIssues(card, paths, `properties.${index}`, input.residence)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['properties', index, ...issue.path],
          message: issue.message,
        });
      }
    });
  }

  /*
    خيمة is only for a لاجئ — but only answerable while صفة الإقامة is known.

    Flagged, it is not: the officer has said they could not establish it, and
    refusing a tent on the strength of a status nobody has recorded would turn
    a flag on one field into a rejection of another. The rule re-applies the
    moment someone fills the status in, because it lives in the strict schema
    every later save runs through.
  */
  if (paths.has('personal.residentStatus')) return;

  input.properties.forEach((card, index) => {
    if (card.propertyType === 'TENT' && input.personal.residentStatus !== 'REFUGEE') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['properties', index, 'propertyType'],
        message: 'الخيمة متاحة لصفة الإقامة «لاجئ» فقط',
      });
    }
  });
}

/**
 * Coerces and normalises what survived, dropping every flagged value.
 *
 * Only reachable once `unexcusedIssues` found nothing, which is what makes the
 * `parse` calls here safe: every field still present has already been validated
 * by the strict schema against the identical field rule, so the partial schemas
 * cannot fail on it. Their job is the coercion the strict pass would have done
 * — a phone to E.164, an area to a number — for a record it could not return
 * because it had (correctly) refused it.
 */
function shapeSubmission(input: SubmissionInput) {
  /*
    The blanket reason's flags blank their fields too.

    They are flags in every sense — same kind, same reason string, same
    per-field granularity — so the field each one names is emptied exactly as an
    officer's own flag empties it. Using only `input.flags` here would store the
    half-typed value the officer left behind on a field the record has just
    declared unestablished.
  */
  const flags = allFlags(input);
  const paths = flaggedPaths(flags);
  const schemas = sectionSchemas(input.residence);

  return {
    residence: input.residence,
    /*
      Cast to the household shape because every consumer reads the sections by
      field name and treats each one as possibly absent — which, for an owner
      record, every household field is. Typing the union out would push a
      `'residencePlace' in personal` check into every reader for no safety the
      optional fields do not already give.
    */
    personal: schemas.partialPersonal.parse(
      withoutFlagged(input.personal, 'personal', paths),
    ) as z.infer<typeof partialPersonalDetailsSchema> & { residencePlace?: string; livesAbroad?: boolean },
    contact: schemas.partialContact.parse(
      withoutFlagged(input.contact, 'contact', paths),
    ) as z.infer<typeof partialContactDetailsSchema> & {
      localContactName?: string;
      localContactPhone?: string;
    },
    properties: input.properties.map((card, index) => {
      const id = typeof card.id === 'string' ? card.id : undefined;
      return {
        ...(id ? { id } : {}),
        ...partialPropertyEntrySchema.parse(
          branchFieldsOnly(withoutFlagged(card, `properties.${index}`, paths)),
        ),
      };
    }),
    /**
     * Kept on the record alongside the per-field flags it produced.
     *
     * Redundant with them by design: every flag already carries the sentence,
     * and this is the statement that they came from one. It is what lets a
     * reviewer tell «the officer wrote one reason for the whole visit» from
     * «the officer wrote the same sentence thirty times», which are different
     * conversations to have with them.
     */
    blanketFlagReason: input.blanketFlagReason?.trim() || undefined,
    /*
      Carried through untouched, and emptied to `undefined` rather than kept as
      `''`: a note somebody opened and closed without typing is not a note, and
      storing the empty string would make «هل هناك ملاحظة؟» answerable only by
      checking its length.
    */
    notes: input.notes?.trim() || undefined,
    /*
      Only the officer's own flags survive the wire.

      `UNVERIFIED` says "this value exists and the municipality's records do not
      confirm it", which is a claim only something holding those records can
      make. Accepting one from a browser would let a client mark its own record
      reviewed-and-fine, or — the likelier accident — replay a stale cadastre
      verdict from a phone that queued the record days before the parcel was
      imported. The server re-derives them on every write instead.
    */
    flags: allFlags(input).filter(isUnestablished),
    clientSubmissionId: input.clientSubmissionId,
    // Carried through untouched — see `duplicateReviewAnswerSchema`.
    ...(input.reviewDuplicates ? { reviewDuplicates: true as const } : {}),
    ...(input.duplicateReview ? { duplicateReview: input.duplicateReview } : {}),
    ...(input.expectedVersion ? { expectedVersion: input.expectedVersion } : {}),
    ...(input.removals?.length ? { removals: input.removals } : {}),
    ...(input.changeReason ? { changeReason: input.changeReason } : {}),
    ...(input.movedOn ? { movedOn: input.movedOn } : {}),
  };
}

/**
 * `clientSubmissionId` — the browser's own name for this submission.
 *
 * A record filed offline is given an id before it is ever sent, and that id
 * travels with every retry. It is what makes syncing safe to repeat: a queued
 * record whose response was lost to the same bad connection that queued it is
 * re-sent, recognised, and answered with the registration it already created
 * rather than registering the person a second time.
 */
const submissionEnvelope = {
  /**
   * نوع الملف — a household living in the town, or an owner who lives
   * elsewhere. Defaulted so every submission already queued on a phone, and
   * every client that predates the field, keeps meaning what it meant.
   */
  residence: citizenResidenceSchema.default('RESIDENT'),
  personal: personSection,
  contact: personSection,
  flags: fieldFlagsSchema,
  /**
   * «سبب عام لنقص البيانات» — one reason for the whole visit.
   *
   * The same four-character floor the per-field reason has, and for the same
   * reason: «لا» records that somebody pressed the button, not why the data is
   * missing, and this one sentence is about to be copied onto every gap in the
   * record. See `autoFlags` for exactly which gaps it may cover — the name and
   * the three discriminators are not among them, and neither is a field whose
   * value is present but wrong.
   */
  blanketFlagReason: z
    .string()
    .trim()
    .min(4, 'يرجى ذكر سبب عدم اكتمال البيانات')
    .max(300, 'السبب طويل جداً')
    .optional(),
  /**
   * «حالة الوحدة» was asked — the current form sets this on every submission,
   * because it requires the answer of an owner on screen before sending
   * (2026-09-30). A payload without it came from a form that never asked, and
   * its missing answers are flagged rather than refused (`unasked`).
   */
  unitStatusAsked: z.boolean().optional(),
  /**
   * «ملاحظات» — whatever the officer needs to say that no field asks for.
   *
   * Free text and genuinely optional, which is the whole design: the form is a
   * long list of required answers, and the things that actually matter at a
   * doorstep are frequently not among them. «الأسرة تنتقل نهاية الشهر»،
   * «الدرج مكسور، الزيارة القادمة من الخلف»، «الأخ يدفع عن الوالدة» — each of
   * these used to be written on the back of a paper form and lost, or forced
   * into `blanketFlagReason`, which is a different thing entirely and carries
   * a consequence: that one propagates onto every gap in the record and lands
   * it at «يتطلب مراجعة». A note is a note. It flags nothing, excuses nothing,
   * and changes no status.
   *
   * Capped at 2000 rather than the 300 a flag reason gets. A reason has to fit
   * beside thirty field names; this is the only place on the record where
   * somebody can write a paragraph, and truncating it into uselessness is how
   * a notes field stops being used at all.
   */
  notes: z
    .string()
    .trim()
    .max(2000, 'الملاحظات طويلة جداً')
    .optional(),
  clientSubmissionId: uuid.optional(),
  /**
   * The officer's answer to «هل هو مسجَّل مسبقاً؟», when it was put to them.
   *
   * On a creation: which records they looked at and said are somebody else,
   * which people they confirmed share this phone, and one sentence for why.
   * On an edit: that the «سجل مشابه» a queued filing was held for has been
   * checked and is a different person.
   */
  duplicateReview: z.lazy(() => duplicateReviewAnswerSchema).optional(),
  /**
   * The file as it stood when this form was opened (`getEditable().version`).
   *
   * On an edit, a save whose version no longer matches is refused and the
   * officer is told who changed the file since — rather than one officer's
   * save silently replacing another's. On 2026-09-16 two officers edited one
   * registration for 45 minutes and the record ended up contradicting itself.
   * Absent means "do not check", which is what every older client sends.
   */
  expectedVersion: z.string().trim().max(200).optional(),
  /**
   * «سبب التعديل» — why a high-impact field is being corrected: صفة الإقامة,
   * an identity number that already held a value, نوع الملف, or a card's
   * owner/tenant capacity or رقم العقار (see `highImpactChanges`). Required by
   * the server when one of those changes; kept on the audit row with the change.
   */
  changeReason: z.string().trim().min(3, 'اذكر سبب التعديل').max(500, 'السبب طويل جداً').optional(),
  /**
   * «تاريخ الانتقال» — the day a change of نوع الملف took effect, when the
   * person really moved into or out of the town («تغيير الإقامة»). Kept on the
   * audit row, so a bill raised before the move reads as right and one raised
   * after it as affected. Ignored when the residence does not change; absent on
   * a correction of a residence recorded wrongly.
   */
  movedOn: z.coerce
    .date(typeError({ invalid: 'تاريخ الانتقال غير صالح' }))
    .refine((value) => value.getTime() <= Date.now() + 60_000, 'تاريخ الانتقال في المستقبل')
    .optional(),
};

/**
 * What the officer said when the save stopped to ask about a possible duplicate.
 *
 * Every list names only records the officer was *shown*: the server re-runs
 * the check and asks again about anybody not on it, so an answer given about
 * one person can never wave through a second who was registered in between.
 */
const duplicateReviewAnswerSchema = z.object({
  /** Records offered as possibly this person, confirmed to be somebody else. */
  differentFrom: z.array(uuid).max(20).default([]),
  /** People already on file with this phone, confirmed to share the line. */
  sharedPhoneWith: z.array(uuid).max(20).default([]),
  /** The phone is also the landlord's number on one of this record's own cards, and that is right. */
  sharedPhoneWithLandlord: z.boolean().default(false),
  reason: z
    .string(typeError({ required: 'يرجى ذكر سبب الاعتبار' }))
    .trim()
    .min(4, 'يرجى ذكر سبب الاعتبار')
    .max(300, 'السبب طويل جداً'),
});

export type DuplicateReviewAnswer = z.infer<typeof duplicateReviewAnswerSchema>;

export const adminCreateCitizenSubmissionSchema = z
  .object({
    ...submissionEnvelope,
    /**
     * «اسألني إن بدا مسجَّلاً مسبقاً» — sent only by a form with a person at it.
     *
     * With it, a creation that looks like somebody already on file is refused
     * with the candidates, so the officer answers before a second record exists.
     * Without it — a record queued offline and delivered hours later, an older
     * build, an import — nothing is refused: nobody is at the screen to answer,
     * and a filing queued in a settlement must not fail on arrival. Such a
     * record is filed and held at «يتطلب مراجعة» with the match named instead.
     */
    reviewDuplicates: z.boolean().optional(),
    properties: z
      .array(rawSection)
      .max(25, 'عدد العقارات كبير جداً — يرجى مراجعة البلدية'),
  })
  .superRefine(unexcusedIssues)
  .transform(shapeSubmission);

export type AdminCitizenSubmission = z.infer<typeof adminCreateCitizenSubmissionSchema>;

export const adminUpdateCitizenSubmissionSchema = z
  .object({
    ...submissionEnvelope,
    /**
     * `passthrough` rather than the bare record the create path uses: the id
     * is the one key on an editing card that has to be *checked* here, since
     * everything else is checked later against the strict schema. The rest of
     * the card still travels untouched, to be read by the same flag-aware pass.
     */
    properties: z
      .array(z.object({ id: uuid.optional() }).passthrough())
      .max(25, 'عدد العقارات كبير جداً — يرجى مراجعة البلدية'),
    /**
     * The officer's answer for each saved card this edit removes — see
     * `cardRemovalSchema`. Optional: an older client or a queued edit sends
     * none, and its removals close the way they always did.
     */
    removals: z.array(cardRemovalSchema).max(25).optional(),
  })
  .superRefine(unexcusedIssues)
  .transform(shapeSubmission);

export type AdminCitizenUpdateSubmission = z.infer<typeof adminUpdateCitizenSubmissionSchema>;

/**
 * «أرشفة الملف» and its undo — the only way a citizen file leaves the register.
 *
 * A citizen record is never deleted (decision, 2026-10-05): a public register
 * keeps who was registered, and erasing a row erases the municipality's own
 * history of it. A file opened by mistake, a duplicate, or a person who moved
 * away is archived instead — `isActive` false, every row it owns kept, skipped
 * by the biller and by sign-in, and back with one click if it was wrong.
 *
 * Archiving requires a written answer to two questions, which go on the Tier 1
 * audit row: **why** (`reason`) and **who asked** (`requestedBy` — the citizen
 * themselves, a relative, the mukhtar, an officer). Reactivating requires
 * neither. `movedOn` is sent by «تغيير الإقامة» when someone moved away.
 */
export const setCitizenActiveSchema = z
  .object({
    isActive: z.boolean(),
    reason: z.string().trim().min(3, 'اذكر السبب').max(500, 'السبب طويل جداً').optional(),
    requestedBy: z
      .string()
      .trim()
      .min(2, 'اذكر من طلب الأرشفة')
      .max(200, 'اسم صاحب الطلب طويل جداً')
      .optional(),
    movedOn: z.coerce
      .date(typeError({ invalid: 'تاريخ الانتقال غير صالح' }))
      .refine((value) => value.getTime() <= Date.now() + 60_000, 'تاريخ الانتقال في المستقبل')
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.isActive) return;
    if (!value.reason) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'اذكر سبب الأرشفة' });
    }
    if (!value.requestedBy) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['requestedBy'], message: 'اذكر من طلب الأرشفة' });
    }
  });

export type SetCitizenActive = z.infer<typeof setCitizenActiveSchema>;

/**
 * Where a filed record stands.
 *
 * `REQUIRES_REVIEW` is not a rejection and not a draft — the citizen is
 * registered, billable and searchable from the moment it is stored. It says
 * only that named parts of the record were never established, and that the
 * reasons why are attached for whoever completes it.
 */
export const CITIZEN_RECORD_STATUS = ['PENDING', 'REQUIRES_REVIEW'] as const;
export type CitizenRecordStatus = (typeof CITIZEN_RECORD_STATUS)[number];

/**
 * A record is «يتطلب مراجعة» exactly when something on it is still open —
 * a field the officer could not establish, or a value the municipality's own
 * records do not confirm. Both are work for a person; neither is a rejection.
 */
export function statusForFlags(flags: readonly FieldFlag[]): CitizenRecordStatus {
  return flags.length > 0 ? 'REQUIRES_REVIEW' : 'PENDING';
}

/**
 * What is said about a رقم العقار the cadastre has never heard of.
 *
 * Stored verbatim on the record, so the person who opens it next month reads
 * the same sentence whether the number was typed at a counter or queued on a
 * phone three days earlier.
 */
export const CADASTRE_UNVERIFIED_REASON =
  'رقم العقار غير مدرج في السجل العقاري للبلدية — يلزم مطابقته مع سند الملكية.';

/**
 * The `UNVERIFIED` flags a submission earns from the cadastre check.
 *
 * This replaced a hard rejection, and the reasoning is worth keeping next to
 * the code. A number absent from the cadastre is *usually* a typo — which is
 * why the check exists — but it is also, routinely, a parcel the survey office
 * has not imported yet, or one recorded under a different form of the same
 * number. Refusing the submission treats the first case as the only case, and
 * it does so at the worst possible moment: offline, the officer is told the
 * record will sync, walks out of the settlement, and the record fails on
 * arrival hours later with nobody there to retype it.
 *
 * So the number is kept exactly as the officer read it, the record is held at
 * «يتطلب مراجعة» with the reason attached, and the typo is caught by the same
 * person who would have had to catch it anyway — with the household's actual
 * data in front of them instead of a blank.
 *
 * A card whose number the officer already flagged `UNESTABLISHED` is skipped:
 * that field has no value to be unconfirmed about, and two flags on one path
 * is a contradiction the storage cannot express.
 */
export function cadastreFlags(
  properties: ReadonlyArray<{ propertyNumber?: string | null }>,
  missing: ReadonlySet<string>,
  officerFlags: readonly FieldFlag[] = [],
): FieldFlag[] {
  const alreadyFlagged = flaggedPaths(officerFlags);

  return properties.flatMap((property, index) => {
    const number = property.propertyNumber?.trim();
    if (!number || !missing.has(number)) return [];

    const path = `properties.${index}.propertyNumber`;
    if (alreadyFlagged.has(path)) return [];

    return [{ path, reason: CADASTRE_UNVERIFIED_REASON, kind: 'UNVERIFIED' as const }];
  });
}
