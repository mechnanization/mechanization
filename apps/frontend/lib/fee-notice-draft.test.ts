import { describe, expect, it } from 'vitest';
import { CITIZEN_RESIDENCE, createFeeNoticeSchema, FEE_PAYER_PRESET, matchBracket, payerPresetOf } from '@mechanization/shared-schemas';
import {
  chainedFollowers,
  coverage,
  duplicatesConfirmed,
  emptyBracket,
  extendBracket,
  extensionsOf,
  issuePayload,
  matrixIssues,
  nextBracket,
  nextExtensionLevels,
  noticeIssues,
  noticePayload,
  noticeWarnings,
  parcelList,
  presetOf,
  presetPatch,
  PRICED_UNIT_TYPES,
  PROPERTY_KINDS,
  standardBrackets,
  statesApplyTo,
  toMatrix,
  typeNamesById,
  typeNamesOf,
  typeRefOf,
  wholeMetres,
  UNIT_TYPE_PRESETS,
  withExtensions,
  type BracketDraft,
  type NoticeDraft,
} from './fee-notice-draft';

const bracket = (over: Partial<BracketDraft>): BracketDraft => ({ ...emptyBracket(), touched: true, ...over });

const A = bracket({ code: 'A', labelAr: 'الفئة أ', minArea: '0', maxArea: '100', amount: '1,000,000' });
// «0 – 100» includes 100 m²: the next bracket starts at 101.
const B = bracket({ code: 'B', labelAr: 'الفئة ب', minArea: '101', maxArea: '', amount: '1,500,000' });

const draft = (over: Partial<NoticeDraft> = {}): NoticeDraft => ({
  feeTypeId: '',
  title: 'رسم النظافة',
  amount: '500,000',
  basis: 'PER_UNIT',
  bearer: 'OCCUPANT',
  frequency: 'ANNUALLY',
  audience: 'ALL',
  categories: [...PROPERTY_KINDS],
  unitTypeIds: null,
  zoneIds: [],
  parcels: '',
  unitIds: null,
  unitStates: null,
  residences: [...CITIZEN_RESIDENCE],
  scopeConfirmed: false,
  duplicatesConfirmed: [],
  targetCitizenId: '',
  dueDate: '2026-12-31',
  instructions: '',
  matrixBrackets: [],
  lateFeeApplies: true,
  latePenaltyPercent: '',
  ...over,
});

describe('toMatrix', () => {
  it('reads the typed figures, Arabic-Indic digits and separators included, and an empty ceiling as none', () => {
    expect(toMatrix([bracket({ code: ' A ', labelAr: 'أ', minArea: '٠', maxArea: '١٠٠', amount: '١٬٠٠٠٬٠٠٠' })])).toMatchObject([
      { code: 'A', minArea: 0, maxArea: 101, amount: 1_000_000 },
    ]);
    expect(toMatrix([B])[0]!.maxArea).toBeNull();
  });

  it('sends a range typed with both ends included as the engine reads it: «0 – 50» as [0, 51), «51 – 60» as [51, 61)', () => {
    const sent = toMatrix([bracket({ minArea: '0', maxArea: '50' }), bracket({ minArea: '51', maxArea: '60' })]);
    expect(sent.map((row) => [row.minArea, row.maxArea])).toEqual([
      [0, 51],
      [51, 61],
    ]);
    // 50 m² is the first bracket’s, 51 m² the second’s, and nothing between them is left out.
    expect(matchBracket({ unitType: 'APARTMENT', unitArea: 50 }, sent)).toMatchObject({ kind: 'matched', bracket: { minArea: 0 } });
    expect(matchBracket({ unitType: 'APARTMENT', unitArea: 50.4 }, sent)).toMatchObject({ kind: 'matched', bracket: { minArea: 0 } });
    expect(matchBracket({ unitType: 'APARTMENT', unitArea: 51 }, sent)).toMatchObject({ kind: 'matched', bracket: { minArea: 51 } });
  });
});

describe('wholeMetres', () => {
  it('keeps the whole metres typed, Arabic-Indic digits read as Latin, and stops at a decimal mark', () => {
    expect(wholeMetres('١٢٠')).toBe('120');
    expect(wholeMetres('50.5')).toBe('50');
    expect(wholeMetres('0.5')).toBe('0');
    expect(wholeMetres('٥٠٫٧')).toBe('50');
    expect(wholeMetres('1,000')).toBe('1000');
  });
});

describe('matrixIssues', () => {
  it('takes a table that runs from one bracket into the next', () => {
    expect(matrixIssues([A, B]).ok).toBe(true);
  });

  it('refuses a bracket starting at the last one’s «حتى», which it already includes, and one skipping a metre', () => {
    expect(matrixIssues([A, { ...B, minArea: '100' }]).rows[1]?.minArea).toBe('الفئة «B» تتداخل مع الفئة «A» في المساحة');
    expect(matrixIssues([A, { ...B, minArea: '102' }]).rows[1]?.minArea).toBe(
      'بين الفئة «A» والفئة «B» مساحات لا تقع في أي فئة',
    );
  });

  it('puts an overlap on the row that overlaps, in the schema’s words', () => {
    const overlapping = bracket({ code: 'B', labelAr: 'ب', minArea: '90', maxArea: '', amount: '1' });
    const issues = matrixIssues([A, overlapping]);
    expect(issues.ok).toBe(false);
    expect(issues.rows[1]?.minArea).toBe('الفئة «B» تتداخل مع الفئة «A» في المساحة');
    expect(issues.rows[0]).toEqual({});
  });

  it('marks a blank figure on its own field, and an empty table across it', () => {
    expect(matrixIssues([bracket({ code: 'A', labelAr: 'أ', minArea: '0', amount: '' })]).rows[0]?.amount).toBeDefined();
    expect(matrixIssues([]).table).toBe('أضف فئة واحدة على الأقل');
  });
});

describe('noticePayload', () => {
  it('sends every kind ticked as «جميع المواطنين», one as targetCategory, several as a list', () => {
    expect(noticePayload(draft())).toMatchObject({ targetType: 'ALL_CITIZENS', targetCategory: undefined, targetCategories: undefined });
    expect(noticePayload(draft({ categories: ['LAND'] }))).toMatchObject({
      targetType: 'BUILDING_CATEGORY',
      targetCategory: 'LAND',
      targetCategories: undefined,
    });
    // In the list's own order, whatever order they were ticked in.
    expect(noticePayload(draft({ categories: ['TENT', 'BUILDING'] }))).toMatchObject({
      targetType: 'BUILDING_CATEGORY',
      targetCategory: undefined,
      targetCategories: ['BUILDING', 'TENT'],
    });
  });

  describe('the unit types, the place and one person’s units (BF-32)', () => {
    const type = '11111111-1111-4111-8111-111111111111';
    const other = '22222222-2222-4222-8222-222222222222';
    const zone = '33333333-3333-4333-8333-333333333333';

    it('sends types as ids, and with them only land and tents as kinds: buildings and houses come in by their type', () => {
      expect(noticePayload(draft({ unitTypeIds: [type, other], categories: ['BUILDING', 'HOUSE'] }))).toMatchObject({
        targetType: 'BUILDING_CATEGORY',
        unitTypeIds: [type, other],
        targetCategory: undefined,
        targetCategories: undefined,
      });
      expect(noticePayload(draft({ unitTypeIds: [type], categories: ['BUILDING', 'HOUSE', 'LAND'] }))).toMatchObject({
        unitTypeIds: [type],
        targetCategory: 'LAND',
      });
    });

    it('sends «every type» as nothing, and an empty choice of types as nothing the schema then refuses on the types', () => {
      expect(noticePayload(draft({ unitTypeIds: null })).unitTypeIds).toBeUndefined();
      const empty = draft({ unitTypeIds: [], categories: ['BUILDING', 'HOUSE'] });
      expect(noticePayload(empty).unitTypeIds).toBeUndefined();
      expect(noticeIssues(empty).unitTypeIds).toBeDefined();
      expect(noticeIssues(empty).targetCategories).toBeUndefined();
    });

    it('sends a place for a notice to building categories, beside every kind, and not as «all citizens»', () => {
      expect(noticePayload(draft({ zoneIds: [zone] }))).toMatchObject({ targetType: 'BUILDING_CATEGORY', zoneIds: [zone], targetCategory: undefined });
      expect(noticePayload(draft({ parcels: '١٥٥٣، 1554\n1553 ' }))).toMatchObject({ targetType: 'BUILDING_CATEGORY', propertyNumbers: ['1553', '1554'] });
      expect(noticePayload(draft()).zoneIds).toBeUndefined();
      expect(noticePayload(draft()).propertyNumbers).toBeUndefined();
    });

    it('keeps the place for the clerk while he looks at one person, and sends none with it', () => {
      const individual = draft({ audience: 'INDIVIDUAL', targetCitizenId: '0c5a7a65-58a3-4a54-9b0c-c4f0d81b6a0e', zoneIds: [zone], parcels: '1' });
      expect(noticePayload(individual)).toMatchObject({ targetType: 'INDIVIDUAL_CITIZEN', zoneIds: undefined, propertyNumbers: undefined });
    });

    it('sends one person’s chosen units alone, and narrows his units by kind or type when he has chosen none', () => {
      const person = { audience: 'INDIVIDUAL', targetCitizenId: '0c5a7a65-58a3-4a54-9b0c-c4f0d81b6a0e' } as const;
      expect(noticePayload(draft({ ...person, unitIds: [type], categories: ['LAND'], unitTypeIds: [other] }))).toMatchObject({
        targetType: 'INDIVIDUAL_CITIZEN',
        unitIds: [type],
        targetCategory: undefined,
        unitTypeIds: undefined,
      });
      expect(noticePayload(draft({ ...person, unitIds: null, unitTypeIds: [other] }))).toMatchObject({ unitIds: undefined, unitTypeIds: [other] });
      expect(noticePayload(draft({ ...person, unitIds: null, categories: ['HOUSE'] }))).toMatchObject({ targetCategory: 'HOUSE' });
      // A notice to a person who holds everything: nothing narrows it.
      expect(noticePayload(draft(person))).toMatchObject({ targetCategory: undefined, targetCategories: undefined, unitIds: undefined });
    });

    it('is refused on its units when none is chosen, and on the parcels when there are too many', () => {
      const person = { audience: 'INDIVIDUAL', targetCitizenId: '0c5a7a65-58a3-4a54-9b0c-c4f0d81b6a0e' } as const;
      expect(noticeIssues(draft({ ...person, unitIds: [] })).unitIds).toBeDefined();
      expect(noticeIssues(draft({ parcels: Array.from({ length: 1001 }, (_, i) => String(i + 1)).join(' ') })).propertyNumbers).toBeDefined();
    });

    it('reads a pasted list of parcels: every separator, every digit, none twice', () => {
      expect(parcelList('')).toEqual([]);
      expect(parcelList(' 1553,١٥٥٤؛ 1553\n۱۵۵۶\t')).toEqual(['1553', '1554', '1556']);
    });
  });

  it('sends no scope for a notice that names none of it — the notice from before', () => {
    const payload = noticePayload(draft());
    expect(payload.unitStates).toBeUndefined();
    expect(payload.residences).toBeUndefined();
    expect(noticePayload(draft({ unitStates: ['OWNER_OCCUPIED', 'RENTED', 'FREE_OCCUPIED', 'SEASONAL'] })).unitStates).toBeUndefined();
  });

  it('sends the unit states only where they differ from the bearer’s, and under FLAT only for a notice aimed at units (BF-77)', () => {
    const all = ['OWNER_OCCUPIED', 'RENTED', 'FREE_OCCUPIED', 'SEASONAL', 'VACANT', 'UNDER_CONSTRUCTION'] as const;
    expect(noticePayload(draft({ unitStates: [...all] })).unitStates).toEqual([...all]);
    expect(noticePayload(draft({ bearer: 'OWNER', unitStates: [...all] })).unitStates).toBeUndefined();
    // A FLAT notice to everyone (every kind, no type, no place) has no unit to judge.
    expect(noticePayload(draft({ basis: 'FLAT', unitStates: ['VACANT'] })).unitStates).toBeUndefined();
    // Aimed at a kind, a type, a place or one person's chosen units, the payer table decides who is liable: sent.
    const aimed = { basis: 'FLAT' as const, bearer: 'OWNER' as const, unitStates: ['VACANT' as const] };
    expect(noticePayload(draft({ ...aimed, categories: ['LAND'] })).unitStates).toEqual(['VACANT']);
    expect(noticePayload(draft({ ...aimed, unitTypeIds: ['5b0f6d2e-1c3a-4e1f-9a52-0d7f3c9e8a11'] })).unitStates).toEqual(['VACANT']);
    expect(noticePayload(draft({ ...aimed, zoneIds: ['6c1a7e3f-2d4b-4f20-8b63-1e8a4dae9b22'] })).unitStates).toEqual(['VACANT']);
    expect(noticePayload(draft({ ...aimed, parcels: '1204' })).unitStates).toEqual(['VACANT']);
    // The bearer's own states are never sent, as under any basis.
    expect(noticePayload(draft({ basis: 'FLAT', bearer: 'OWNER', categories: ['LAND'] })).unitStates).toBeUndefined();
  });

  it('knows when «من يدفع» decides anything: every rate-based basis, and a FLAT notice aimed at units (BF-77)', () => {
    expect(statesApplyTo(draft())).toBe(true);
    expect(statesApplyTo(draft({ basis: 'FLAT' }))).toBe(false);
    expect(statesApplyTo(draft({ basis: 'FLAT', categories: ['LAND'] }))).toBe(true);
    expect(statesApplyTo(draft({ basis: 'FLAT', parcels: '1204' }))).toBe(true);
    // One person: nothing aims it until he is narrowed to a kind, a type or chosen units.
    expect(statesApplyTo(draft({ basis: 'FLAT', audience: 'INDIVIDUAL' }))).toBe(false);
    expect(statesApplyTo(draft({ basis: 'FLAT', audience: 'INDIVIDUAL', unitIds: ['7d2b8f40-3e5c-4a31-9c74-2f9b5ebfac33'] }))).toBe(true);
  });

  it('sends the kinds of file only when one is left out, and never for one citizen', () => {
    expect(noticePayload(draft({ residences: ['RESIDENT'] })).residences).toEqual(['RESIDENT']);
    expect(noticePayload(draft({ audience: 'INDIVIDUAL', residences: ['RESIDENT'] })).residences).toBeUndefined();
  });

  it('sends a citizen only with a notice to one', () => {
    expect(noticePayload(draft({ targetCitizenId: 'abc' })).targetCitizenId).toBeUndefined();
    expect(noticePayload(draft({ audience: 'INDIVIDUAL', targetCitizenId: 'abc' })).targetCitizenId).toBe('abc');
    // A kind narrows that person's units (BF-25); it names nobody else.
    expect(noticePayload(draft({ audience: 'INDIVIDUAL', targetCitizenId: 'abc', categories: ['LAND'] }))).toMatchObject({
      targetType: 'INDIVIDUAL_CITIZEN',
      targetCategory: 'LAND',
    });
  });

  it('sends the table with an amount of 0 under TIERED_AREA, and no table under any other basis', () => {
    const tiered = noticePayload(draft({ basis: 'TIERED_AREA', amount: '999', matrixBrackets: [A, B] }));
    expect(tiered.amount).toBe(0);
    expect(tiered.matrixBrackets).toHaveLength(2);
    const perUnit = noticePayload(draft({ matrixBrackets: [A] }));
    expect(perUnit).toMatchObject({ amount: 500_000 });
    expect(perUnit.matrixBrackets).toBeUndefined();
  });

  it('reads a flat amount typed on an Arabic layout — `\\D` dropped every Arabic-Indic digit', () => {
    expect(noticePayload(draft({ basis: 'FLAT', amount: '٥٠٠٬٠٠٠' })).amount).toBe(500_000);
    expect(noticePayload(draft({ basis: 'FLAT', amount: '۵۰۰۰۰۰' })).amount).toBe(500_000);
    expect(noticePayload(draft({ basis: 'FLAT', amount: '٥0٠،000' })).amount).toBe(500_000);
    expect(noticePayload(draft({ basis: 'FLAT', amount: '' })).amount).toBe(0);
  });
});

describe('noticeIssues', () => {
  it('takes a notice the server would take', () => {
    expect(noticeIssues(draft())).toEqual({});
  });

  it('names each refused field in the schema’s words', () => {
    const issues = noticeIssues(draft({ title: ' ab ', amount: '', dueDate: '' }));
    expect(issues.title).toBe('اسم الرسم قصير جداً');
    expect(issues.amount).toBeDefined();
    expect(issues.dueDate).toBe('تاريخ الاستحقاق مطلوب');
    expect(issues.targetCitizenId).toBeUndefined();
  });

  it('asks for the citizen of a notice to one, and reads an Arabic-Indic amount as given', () => {
    const issues = noticeIssues(draft({ basis: 'FLAT', amount: '٥٠٠٬٠٠٠', audience: 'INDIVIDUAL' }));
    expect(issues).toEqual({ targetCitizenId: 'اختر المواطن المستهدف' });
  });
});

describe('standardBrackets', () => {
  it('fills nine dwelling brackets A to I, each starting the metre after the one before ends, the last open, every fee blank', () => {
    const brackets = standardBrackets();
    expect(brackets.map((row) => row.code)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']);
    expect(brackets[0]).toMatchObject({ labelAr: 'الفئة أ', minArea: '0', maxArea: '100', amount: '', levels: '1' });
    expect(brackets[1]).toMatchObject({ minArea: '101', maxArea: '150' });
    expect(brackets[8]).toMatchObject({ labelAr: 'الفئة ط', minArea: '501', maxArea: '' });
    brackets.slice(1).forEach((row, at) => expect(Number(row.minArea)).toBe(Number(brackets[at]!.maxArea) + 1));
    expect(brackets.every((row) => presetOf(row.unitTypes) === 'residential')).toBe(true);
    expect(new Set(brackets.map((row) => row.key)).size).toBe(9);
  });

  it('passes the server schema once the fees are typed', () => {
    const priced = standardBrackets().map((row) => ({ ...row, amount: '1,000,000' }));
    expect(matrixIssues(priced).ok).toBe(true);
    expect(matrixIssues(standardBrackets()).ok).toBe(false);
  });
});

describe('presetOf', () => {
  it('names a quick pick only for its exact set of types, in any order', () => {
    expect(presetOf(['INDEPENDENT_HOUSE', 'APARTMENT'])).toBe('residential');
    expect(presetOf(['SHOP', 'OFFICE', 'CLINIC', 'WAREHOUSE'])).toBe('commercial');
    expect(presetOf([...PRICED_UNIT_TYPES])).toBe('all');
    expect(presetOf(['APARTMENT'])).toBeNull();
    expect(presetOf(['SHOP', 'OFFICE', 'CLINIC', 'WAREHOUSE', 'GARAGE'])).toBeNull();
    expect(presetOf([])).toBeNull();
  });

  it('leaves the garage out of both groups', () => {
    expect(UNIT_TYPE_PRESETS.residential).not.toContain('GARAGE');
    expect(UNIT_TYPE_PRESETS.commercial).not.toContain('GARAGE');
    expect(UNIT_TYPE_PRESETS.all).toContain('GARAGE');
  });
});

describe('nextBracket', () => {
  it('starts the metre after the last bracket ends, on its scale', () => {
    const last = bracket({ unitTypes: ['SHOP'], levels: '1', minArea: '0', maxArea: '50' });
    expect(nextBracket([last])).toMatchObject({ unitTypes: ['SHOP'], levels: '1', minArea: '51', maxArea: '' });
    expect(nextBracket([])).toMatchObject({ minArea: '', unitTypes: ['APARTMENT'] });
  });

  it('names the first «A» and «الفئة أ», and each after it the next letter', () => {
    expect(nextBracket([])).toMatchObject({ code: 'A', labelAr: 'الفئة أ' });
    let table: BracketDraft[] = [];
    for (let press = 0; press < 5; press += 1) table = [...table, nextBracket(table)];
    expect(table.map((row) => row.code)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(table.map((row) => row.labelAr)).toEqual(['الفئة أ', 'الفئة ب', 'الفئة ج', 'الفئة د', 'الفئة هـ']);
  });

  it('goes on after the template, past an extension, and from the highest letter rather than the count', () => {
    expect(nextBracket(standardBrackets())).toMatchObject({ code: 'J', labelAr: 'الفئة ي' });
    const a = bracket({ code: 'A', unitTypes: ['APARTMENT'] });
    expect(nextBracket(extendBracket([a], a.key)).code).toBe('B');
    expect(nextBracket([bracket({ code: 'A' }), bracket({ code: 'D' })]).code).toBe('E');
    expect(nextBracket([bracket({ code: 'Z' })]).code).toBe('');
  });
});

describe('chainedFollowers', () => {
  it('finds the bracket starting the metre after this ceiling on a shared scale, Arabic-Indic digits included', () => {
    const [a, b, c] = standardBrackets();
    expect(chainedFollowers([a!, b!, c!], 0)).toEqual([b!.key]);
    const arabic = { ...b!, minArea: '١٠١' };
    expect(chainedFollowers([a!, arabic], 0)).toEqual([arabic.key]);
  });

  it('ignores a bracket on another scale, and a ceiling that is not a figure', () => {
    const [a, b] = standardBrackets();
    expect(chainedFollowers([a!, { ...b!, unitTypes: ['SHOP'] }], 0)).toEqual([]);
    expect(chainedFollowers([a!, { ...b!, levels: '2' }], 0)).toEqual([]);
    expect(chainedFollowers([{ ...a!, maxArea: '' }, b!], 0)).toEqual([]);
  });
});

describe('coverage', () => {
  it('draws the flat and the house priced alike as one bar with no gap', () => {
    const scales = coverage(standardBrackets());
    expect(scales).toHaveLength(1);
    expect(scales[0]!.unitTypes).toEqual(['APARTMENT', 'INDEPENDENT_HOUSE']);
    expect(scales[0]!.steps.every((step) => step.kind === 'bracket' && !step.overlaps)).toBe(true);
    expect(scales[0]!.steps[0]).toMatchObject({ code: 'A', min: 0, max: 100 });
    expect(scales[0]!.steps.at(-1)).toMatchObject({ code: 'I', min: 501, max: null });
  });

  it('marks a gap and an overlap where they fall, in order of area, both ends of each included', () => {
    const rows = [
      bracket({ code: 'B', minArea: '120', maxArea: '200' }),
      bracket({ code: 'A', minArea: '0', maxArea: '100' }),
      bracket({ code: 'C', minArea: '150', maxArea: '' }),
    ];
    expect(coverage(rows)[0]!.steps).toEqual([
      { kind: 'bracket', index: 1, code: 'A', min: 0, max: 100, overlaps: false },
      { kind: 'gap', from: 101, to: 119 },
      { kind: 'bracket', index: 0, code: 'B', min: 120, max: 200, overlaps: false },
      { kind: 'bracket', index: 2, code: 'C', min: 150, max: null, overlaps: true },
    ]);
  });

  it('keeps scales apart, and leaves out a bracket whose area is not typed yet', () => {
    const rows = [
      bracket({ code: 'A', unitTypes: ['APARTMENT'], minArea: '0', maxArea: '' }),
      bracket({ code: 'S', unitTypes: ['SHOP'], minArea: '0', maxArea: '' }),
      bracket({ code: 'D', unitTypes: ['APARTMENT'], levels: '2', minArea: '', maxArea: '' }),
    ];
    const scales = coverage(rows);
    expect(scales.map((scale) => [scale.unitTypes, scale.levels])).toEqual([
      [['APARTMENT'], 1],
      [['SHOP'], 1],
    ]);
  });
});

describe('the scope’s warnings (0100)', () => {
  const unoccupied = ['OWNER_OCCUPIED', 'RENTED', 'FREE_OCCUPIED', 'SEASONAL', 'VACANT'] as const;

  it('raises none for a notice that charges what the law does', () => {
    expect(noticeWarnings(draft())).toEqual([]);
    expect(noticeWarnings(draft({ bearer: 'OWNER' }))).toEqual([]);
  });

  it('warns of an occupancy fee on empty units, of a status left out, and of a kind of file left out', () => {
    expect(noticeWarnings(draft({ unitStates: [...unoccupied] }))).toEqual(['UNOCCUPIED_CHARGED']);
    expect(noticeWarnings(draft({ unitStates: ['OWNER_OCCUPIED'] }))).toEqual(['STATE_LEFT_OUT']);
    expect(noticeWarnings(draft({ residences: ['RESIDENT'] }))).toEqual(['RESIDENCE_LEFT_OUT']);
    // Under a FLAT notice to everyone the statuses decide nothing, so they warn of nothing; aimed at units they do (BF-77).
    expect(noticeWarnings(draft({ basis: 'FLAT', unitStates: ['VACANT'] }))).toEqual([]);
    expect(noticeWarnings(draft({ basis: 'FLAT', bearer: 'OWNER', categories: ['LAND'], unitStates: ['VACANT'] }))).toEqual([
      'STATE_LEFT_OUT',
    ]);
  });

  it('sends the warnings only once confirmed — and the server refuses the notice without them', () => {
    const warned = draft({ unitStates: [...unoccupied] });
    const issue = (values: typeof warned) => ({ ...issuePayload(values), clientRequestId: '00000000-0000-4000-8000-000000000000' });
    expect(issuePayload(warned).acknowledgedWarnings).toBeUndefined();
    expect(createFeeNoticeSchema.safeParse(issue(warned)).success).toBe(false);
    const confirmed = { ...warned, scopeConfirmed: true };
    expect(issuePayload(confirmed).acknowledgedWarnings).toEqual(['UNOCCUPIED_CHARGED']);
    expect(createFeeNoticeSchema.safeParse(issue(confirmed)).success).toBe(true);
    expect(createFeeNoticeSchema.safeParse(issue(draft())).success).toBe(true);
  });

  it('refuses a notice with no kind ticked and no type chosen, on the kinds', () => {
    expect(noticeIssues(draft({ categories: [] })).targetCategories).toBe('اختر فئة العقارات المستهدفة');
  });
});

describe('«مدّ الفئة»: a bracket priced at more levels', () => {
  const D = bracket({
    code: 'D',
    labelAr: 'الفئة د',
    unitTypes: ['APARTMENT', 'SHOP'],
    minArea: '100',
    maxArea: '150',
    amount: '1,000,000',
  });
  const E = bracket({ code: 'E', labelAr: 'الفئة هـ', unitTypes: ['APARTMENT'], minArea: '150', amount: '2,000,000' });

  it('adds the duplex, then the triplex, under the row, coded D-2 and D-3, its price left to type', () => {
    const once = extendBracket([D, E], D.key);
    const twice = extendBracket(once, D.key);
    expect(twice.map((row) => row.code)).toEqual(['D', 'D-2', 'D-3', 'E']);
    expect(twice.map((row) => row.levels)).toEqual(['1', '2', '3', '1']);
    expect(twice[1]).toMatchObject({ extendsKey: D.key, labelAr: 'الفئة د', minArea: '100', maxArea: '150', amount: '' });
  });

  it('keeps every unit type of its base on screen, and sends the dwellings among them: a shop has no duplex', () => {
    const all = bracket({ code: 'A', labelAr: 'أ', unitTypes: [...PRICED_UNIT_TYPES], minArea: '0', maxArea: '', amount: '1' });
    const table = extendBracket([all], all.key).map((row) => (row.extendsKey ? { ...row, amount: '2' } : row));
    expect(table[1]!.unitTypes).toEqual([...PRICED_UNIT_TYPES]);
    expect(presetOf(table[1]!.unitTypes)).toBe('all');
    expect(toMatrix(table)[1]!.unitTypes).toEqual(['APARTMENT', 'INDEPENDENT_HOUSE']);
    expect(matrixIssues(table).ok).toBe(true);
  });

  it('gives every row its own key, so an extension never follows another row', () => {
    const keys = new Set(Array.from({ length: 500 }, () => emptyBracket().key));
    expect(keys.size).toBe(500);
  });

  it('stops at the most levels a dwelling has, and offers nothing for a bracket with no dwelling type', () => {
    let table: BracketDraft[] = [D];
    for (let press = 0; press < 10; press += 1) table = extendBracket(table, D.key);
    expect(extensionsOf(table, D.key).map((row) => row.levels)).toEqual(['2', '3', '4', '5', '6']);
    expect(nextExtensionLevels(table, D.key)).toBeNull();
    const shops = bracket({ code: 'S', unitTypes: ['SHOP'] });
    expect(nextExtensionLevels([shops], shops.key)).toBeNull();
    expect(nextExtensionLevels(table, table[1]!.key)).toBeNull();
  });

  it('keeps an extension in step with its base, and drops it with the base', () => {
    const table = extendBracket([D, E], D.key);
    const renamed = withExtensions(table.map((row) => (row.key === D.key ? { ...row, code: 'X', maxArea: '160' } : row)));
    expect(renamed[1]).toMatchObject({ code: 'X-2', maxArea: '160', amount: '' });
    expect(withExtensions(renamed.filter((row) => row.key !== D.key)).map((row) => row.code)).toEqual(['E']);
  });

  it('sends each extension as a bracket on its own scale, which the schema takes', () => {
    const table = withExtensions(
      extendBracket([{ ...D, unitTypes: ['APARTMENT'], minArea: '0', maxArea: '' }], D.key).map((row) =>
        row.extendsKey ? { ...row, amount: '1,800,000' } : row,
      ),
    );
    expect(toMatrix(table)[1]).toMatchObject({ code: 'D-2', levels: 2, amount: 1800000, unitTypes: ['APARTMENT'] });
    expect(matrixIssues(table).ok).toBe(true);
  });

  it('starts «أضف فئة» from the last bracket of its own, not from an extension', () => {
    const table = extendBracket([D], D.key);
    const added = nextBracket(table);
    expect(added).toMatchObject({ levels: '1', minArea: '151' });
    expect(added.extendsKey).toBeUndefined();
  });
});

describe('a bracket for the municipality\'s own types (per-type brackets)', () => {
  // Real v4 ids: the schema checks them.
  const MOSQUE = typeRefOf({ id: '3f2b8c1e-5d4a-4e6b-9a7c-1b2d3e4f5a6b', baseType: 'OFFICE', nameAr: 'مسجد', nameEn: 'Mosque' });
  const VILLA = typeRefOf({ id: '8a1c4d2e-6b3f-4c5d-8e7f-9a0b1c2d3e4f', baseType: 'INDEPENDENT_HOUSE', nameAr: 'فيلا', nameEn: null });
  const own = (over: Partial<BracketDraft>) =>
    bracket({ code: 'M', labelAr: 'مساجد', unitTypes: [], minArea: '0', maxArea: '', amount: '700,000', ...over });

  it('sends the type ids beside the bases, and nothing at all when a bracket names no type', () => {
    expect(toMatrix([A])[0]).not.toHaveProperty('unitTypeIds');
    expect(toMatrix([own({ types: [MOSQUE] })])[0]).toMatchObject({ unitTypes: [], unitTypeIds: [MOSQUE.id] });
    expect(toMatrix([own({ types: [MOSQUE], unitTypes: ['SHOP'] })])[0]).toMatchObject({
      unitTypes: ['SHOP'],
      unitTypeIds: [MOSQUE.id],
    });
  });

  it('takes a bracket that names a type and no base, and refuses one that names neither', () => {
    expect(matrixIssues([own({ types: [MOSQUE] })]).ok).toBe(true);
    const neither = matrixIssues([own({ types: [] })]);
    expect(neither.ok).toBe(false);
    expect(neither.rows[0]!.unitTypes).toBeTruthy();
  });

  it('refuses more than one level for a type that is not a dwelling, and takes it for a dwelling\'s', () => {
    const mosque = matrixIssues([own({ types: [MOSQUE], levels: '2' })]);
    expect(mosque.ok).toBe(false);
    expect(mosque.rows[0]!.levels).toBeTruthy();
    expect(matrixIssues([own({ types: [VILLA], levels: '2' })]).ok).toBe(true);
  });

  it('gives a type its own coverage scale, apart from the base it sits on', () => {
    const table = [A, own({ types: [MOSQUE], minArea: '0', maxArea: '200' })];
    const scales = coverage(table);
    expect(scales).toHaveLength(2);
    expect(scales.find((scale) => scale.unitTypeIds.length > 0)).toMatchObject({ unitTypes: [], unitTypeIds: [MOSQUE.id.toLowerCase()] });
    expect(scales.find((scale) => scale.unitTypes.length > 0)?.unitTypeIds).toEqual([]);
  });

  it('keeps a type\'s gap and overlap checks to its own brackets', () => {
    const gappy = [
      own({ code: 'M1', types: [MOSQUE], minArea: '0', maxArea: '50' }),
      own({ code: 'M2', types: [MOSQUE], minArea: '60', maxArea: '' }),
    ];
    expect(coverage(gappy)[0]!.steps.map((step) => step.kind)).toEqual(['bracket', 'gap', 'bracket']);
    // The same areas on the base are another table, so they leave this one whole.
    expect(coverage([...gappy, A]).filter((scale) => scale.unitTypeIds.length > 0)).toHaveLength(1);
  });

  it('extends a dwelling type to more levels, and sends the extension its dwelling types alone', () => {
    const both = own({ types: [MOSQUE, VILLA] });
    const table = extendBracket([both], both.key).map((row) => (row.extendsKey ? { ...row, amount: '900,000' } : row));
    expect(table).toHaveLength(2);
    expect(table[1]!.types).toEqual([MOSQUE, VILLA]);
    expect(toMatrix(table)[1]).toMatchObject({ levels: 2, unitTypeIds: [VILLA.id] });
    expect(matrixIssues(table).ok).toBe(true);
  });

  it('offers no extension for a bracket whose types are all premises', () => {
    const mosques = own({ types: [MOSQUE] });
    expect(nextExtensionLevels([mosques], mosques.key)).toBeNull();
    expect(extendBracket([mosques], mosques.key)).toHaveLength(1);
  });

  it('carries the types to the next bracket, as it carries the bases', () => {
    const next = nextBracket([own({ types: [MOSQUE], maxArea: '100' })]);
    expect(next.types).toEqual([MOSQUE]);
    expect(next.minArea).toBe('101');
  });

  it('names the types in the page\'s language, the Arabic one when there is no English name', () => {
    const row = own({ types: [MOSQUE, VILLA] });
    expect(typeNamesOf(row, 'ar')).toEqual(['مسجد', 'فيلا']);
    expect(typeNamesOf(row, 'en')).toEqual(['Mosque', 'فيلا']);
    expect(typeNamesById([row], 'en').get(MOSQUE.id.toLowerCase())).toBe('Mosque');
  });

  it('sends the same table the preview and the issue take', () => {
    const matrixBrackets = [A, own({ types: [MOSQUE] })];
    const payload = noticePayload(draft({ basis: 'TIERED_AREA', amount: '', matrixBrackets }));
    expect(payload.matrixBrackets?.[1]).toMatchObject({ unitTypeIds: [MOSQUE.id] });
    expect(payload.matrixBrackets?.[0]).not.toHaveProperty('unitTypeIds');
  });
});

describe('«من يدفع»: a preset of the payer table (BF-20)', () => {
  it.each(FEE_PAYER_PRESET)('sets %s’s bearer and states together, and reads back as it', (preset) => {
    const patch = presetPatch(preset);
    expect(payerPresetOf(patch.bearer, patch.unitStates)).toBe(preset);
  });

  /*
    What the earlier controls sent for the same choice — the bearer card, then
    «الوحدات المشمولة» or the boxes — so a preset's notice is stored as before.
  */
  it.each([
    ['ACTUAL_OCCUPANT', { bearer: 'OCCUPANT', unitStates: undefined }],
    ['OWNER', { bearer: 'OWNER', unitStates: undefined }],
    ['TENANTS_ONLY', { bearer: 'OCCUPANT', unitStates: ['RENTED'] }],
    ['FREE_OCCUPANTS_ONLY', { bearer: 'OCCUPANT', unitStates: ['FREE_OCCUPIED'] }],
    ['VACANT_UNITS', { bearer: 'OWNER', unitStates: ['VACANT', 'UNDER_CONSTRUCTION'] }],
  ] as const)('sends %s as the earlier controls sent the same choice', (preset, sent) => {
    const payload = noticePayload(draft({ basis: 'PER_UNIT', ...presetPatch(preset) }));
    expect({ bearer: payload.bearer, unitStates: payload.unitStates }).toEqual(sent);
  });

  it('follows the bearer when the preset is what it charges anyway', () => {
    expect(presetPatch('ACTUAL_OCCUPANT').unitStates).toBeNull();
    expect(presetPatch('OWNER').unitStates).toBeNull();
  });

  it('asks for confirmation before a preset charges less than the law levies', () => {
    expect(noticeWarnings(draft({ basis: 'PER_UNIT', ...presetPatch('TENANTS_ONLY') }))).toEqual(['STATE_LEFT_OUT']);
    expect(noticeWarnings(draft({ basis: 'PER_UNIT', ...presetPatch('ACTUAL_OCCUPANT') }))).toEqual([]);
  });

  it('reads a mix ticked box by box as a custom choice', () => {
    expect(payerPresetOf('OCCUPANT', ['RENTED', 'VACANT'])).toBeNull();
  });
});

describe('an occupancy fee on an empty unit', () => {
  it('asks for confirmation before it reaches one', () => {
    const empty = draft({ basis: 'PER_UNIT', bearer: 'OCCUPANT', unitStates: ['VACANT', 'UNDER_CONSTRUCTION'] });
    expect(noticeWarnings(empty).length).toBeGreaterThan(0);
  });

  it('asks for nothing while it charges what the law does', () => {
    expect(noticeWarnings(draft({ basis: 'PER_UNIT', bearer: 'OCCUPANT', unitStates: null }))).toEqual([]);
  });
});

describe('the duplicate notice confirmation (finding F11)', () => {
  const first = '11111111-1111-4111-8111-111111111111';
  const second = '22222222-2222-4222-8222-222222222222';
  const issue = (values: NoticeDraft) => ({ ...issuePayload(values), clientRequestId: '00000000-0000-4000-8000-000000000000' });

  it('sends no confirmation until the clerk gives one, and the ids once they do', () => {
    expect(issuePayload(draft()).acknowledgedDuplicates).toBeUndefined();
    const confirmed = draft({ duplicatesConfirmed: [first] });
    expect(issuePayload(confirmed).acknowledgedDuplicates).toEqual([first]);
    // What the server takes: the same field, by id.
    expect(createFeeNoticeSchema.safeParse(issue(confirmed)).success).toBe(true);
  });

  it('holds «إصدار» until every duplicate the preview listed is confirmed', () => {
    expect(duplicatesConfirmed(draft(), [])).toBe(true);
    expect(duplicatesConfirmed(draft(), [{ id: first }])).toBe(false);
    expect(duplicatesConfirmed(draft({ duplicatesConfirmed: [first] }), [{ id: first }])).toBe(true);
    // A notice issued since the box was ticked is not covered by it.
    expect(duplicatesConfirmed(draft({ duplicatesConfirmed: [first] }), [{ id: first }, { id: second }])).toBe(false);
  });
});
