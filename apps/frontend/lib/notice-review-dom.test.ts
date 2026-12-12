// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getLabels, unitTypeName } from '@mechanization/shared-schemas';
import type { FeeNoticePreviewResult, FeePreviewChargeRow, FeePreviewLeftOutRow, FeePreviewPayerRow } from '@mechanization/shared-schemas';
import { ApiRequestError, previewFeeLeftOut, previewFeeNotice, previewFeePayerCharges, previewFeePayers, previewFeePayersExport } from '@/lib/api-client';
import { downloadCsv } from '@/lib/csv';
import { NoticeReview } from '@/components/admin/fees/notice-review';
import { TooltipProvider } from '@/components/ui/tooltip';
import { emptyNotice } from '@/lib/claim-draft';
import { emptyBracket, PROPERTY_KINDS, typeRefOf, type NoticeDraft } from '@/lib/fee-notice-draft';

/*
  «المراجعة» (BF-34, D3-479), mounted with the preview's three answers stood in for: the sentence, the figures, the
  distribution, the people left out, the paged and searchable list of payers with one person's bill opened under
  its row, the file, and the confirmations. What it cannot say is how it looks at 360, 768 and 1440px.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollTo = () => {};
Element.prototype.scrollIntoView = () => {};

vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  previewFeeNotice: vi.fn(),
  previewFeePayers: vi.fn(),
  previewFeePayersExport: vi.fn(),
  previewFeePayerCharges: vi.fn(),
  previewFeeLeftOut: vi.fn(),
  logApiError: vi.fn(),
}));
vi.mock('@/lib/csv', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/csv')>()),
  downloadCsv: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, replace() {}, prefetch() {}, back() {} }),
  usePathname: () => '/t/en/a/fees/new',
  useSearchParams: () => new URLSearchParams(),
}));

const messages = {
  ar: JSON.parse(readFileSync(join(__dirname, '../messages/ar.json'), 'utf8')),
  en: JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8')),
};
type Locale = 'ar' | 'en';

const result = (over: Partial<FeeNoticePreviewResult> = {}): FeeNoticePreviewResult =>
  ({
    targetedCitizens: 1_300,
    billedCitizens: 1_240,
    sharedBills: 0,
    chargedUnits: 1_612,
    expectedRevenue: 412_000_000,
    currency: 'LBP',
    brackets: [],
    notCharged: {
      excludedUnits: 0,
      heldUnits: 0,
      uninhabitableUnits: 0,
      feeExemptUnits: 4,
      coOwnerPaidUnits: 0,
      outOfScopeUnits: 0,
      outOfScopeByState: {},
      residenceLeftOut: 0,
      outsideTableUnits: 0,
      alreadyChargedUnits: 0,
    },
    chargedElsewhere: [],
    outsideTable: [],
    unassessable: [],
    people: {
      reached: 1_300,
      charged: 1_240,
      notBilled: 60,
      onlyAsCoOwner: 3,
      notBilledByReason: [
        { reason: 'EXEMPT', count: 40 },
        { reason: 'UNASSESSABLE', count: 20 },
      ],
    },
    breakdowns: {
      byRole: [
        { key: 'owner', units: 1_400, amount: 380_000_000 },
        { key: 'ownerOfEmpty', units: 212, amount: 32_000_000 },
      ],
      byUnitType: [
        { key: 'APARTMENT', units: 1_500, amount: 380_000_000 },
        { key: 'SHOP', units: 112, amount: 32_000_000 },
      ],
      byPropertyKind: [{ key: 'BUILDING', units: 1_612, amount: 412_000_000 }],
      byState: [
        { key: 'OWNER_OCCUPIED', units: 1_400, amount: 380_000_000 },
        { key: null, units: 212, amount: 32_000_000 },
      ],
      byZone: [
        { key: 'SEC-A', label: 'Sector A', units: 1_000, amount: 300_000_000 },
        { key: null, units: 612, amount: 112_000_000 },
      ],
    },
    leftOut: [
      { reason: 'EXEMPT', units: 4 },
      { reason: 'OUT_OF_SCOPE', units: 40 },
      { reason: 'NOT_BORNE', units: 12 },
    ],
    conflicts: [],
    duplicates: [],
    ...over,
  }) as unknown as FeeNoticePreviewResult;

const payer = (n: number, over: Partial<FeePreviewPayerRow> = {}): FeePreviewPayerRow => ({
  citizenId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  name: `Payer ${n}`,
  units: 2,
  amount: 300_000 - n,
  roles: ['owner'],
  ...over,
});
const chargeRow = (over: Partial<FeePreviewChargeRow> = {}): FeePreviewChargeRow => ({
  unitCode: '0101',
  propertyNumber: '45',
  propertyType: 'BUILDING',
  unitType: 'APARTMENT',
  area: 120,
  bracketCode: null,
  bracketLabel: null,
  part: { numerator: 1, denominator: 3 },
  amount: 100_000,
  role: 'owner',
  state: 'OWNER_OCCUPIED',
  ...over,
});

const leftOutRow = (n: number, over: Partial<FeePreviewLeftOutRow> = {}): FeePreviewLeftOutRow => ({
  unitCode: String(n).padStart(4, '0'),
  propertyNumber: String(500 + n),
  unitType: 'APARTMENT',
  propertyType: 'BUILDING',
  area: 80 + n,
  state: 'VACANT',
  holders: 1,
  ...over,
});

const NOTICE: NoticeDraft = { ...emptyNotice(), title: 'Cleaning', dueDate: '2027-01-31', frequency: 'ANNUALLY', amount: '1,000', basis: 'PER_UNIT' };
const roots: Root[] = [];
let queryClient: QueryClient;
let draft: NoticeDraft;
const set = vi.fn((patch: Partial<NoticeDraft>) => {
  draft = { ...draft, ...patch };
});
const onEdit = vi.fn();
const onPreview = vi.fn();

async function mount(locale: Locale, values: NoticeDraft = NOTICE) {
  draft = values;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  const render = () =>
    root.render(
      createElement(QueryClientProvider, {
        client: queryClient,
        children: createElement(NextIntlClientProvider, {
          locale,
          messages: messages[locale],
          children: createElement(TooltipProvider, null, createElement(NoticeReview, {
            values: draft,
            set,
            locale,
            tenant: 't',
            base: '/t/en/a',
            token: 'tok',
            ready: true,
            onPreview,
            onEdit,
          })),
        }),
      }),
    );
  await act(async () => render());
  await settled();
  return { rerender: async () => act(async () => render()) };
}

/** TanStack Query hands its answers to React on a timer, not a microtask. */
const settled = async () => {
  for (let round = 0; round < 2; round++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
};
const text = () => document.body.textContent ?? '';
const q = (selector: string) => document.body.querySelector(selector);
async function click(element: Element | null) {
  expect(element, 'an element to press').toBeTruthy();
  await act(async () => (element as HTMLElement).click());
  await settled();
}
const buttonByLabel = (label: string) => {
  const found = [...document.body.querySelectorAll('button')].find((button) => (button.getAttribute('aria-label') ?? button.textContent ?? '').trim() === label);
  expect(found, `a button «${label}»`).toBeTruthy();
  return found as HTMLButtonElement;
};

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(previewFeeNotice).mockReset().mockResolvedValue(result());
  vi.mocked(previewFeePayers).mockReset().mockImplementation(async (_t, _k, query) => {
    const all = Array.from({ length: 150 }, (_, index) => payer(index + 1));
    const matching = query.search ? all.filter((row) => row.name.toLowerCase().includes(query.search!.toLowerCase())) : all;
    return { items: matching.slice(query.offset, query.offset + query.limit), total: matching.length };
  });
  vi.mocked(previewFeePayersExport).mockReset().mockImplementation(async (_t, _k, query) => {
    const all = Array.from({ length: 150 }, (_, index) => payer(index + 1, index === 0 ? { name: '=SUM(A1)' } : {}));
    const matching = query.search ? all.filter((row) => row.name.toLowerCase().includes(query.search!.toLowerCase())) : all;
    return { items: matching, total: matching.length };
  });
  vi.mocked(previewFeePayerCharges).mockReset().mockResolvedValue({ items: [chargeRow(), chargeRow({ unitCode: '0102', part: { numerator: 1, denominator: 1 }, role: 'owner', state: 'VACANT', amount: 50_000 })] });
  vi.mocked(previewFeeLeftOut).mockReset().mockImplementation(async (_t, _k, query) => {
    const total = query.reason === 'OUT_OF_SCOPE' ? 40 : query.reason === 'NOT_BORNE' ? 12 : 4;
    const all = Array.from({ length: total }, (_, index) => leftOutRow(index + 1));
    const matching = query.search ? all.filter((row) => (row.unitCode ?? '').includes(query.search!) || (row.propertyNumber ?? '').includes(query.search!)) : all;
    return { items: matching.slice(query.offset, query.offset + query.limit), total: matching.length };
  });
  vi.mocked(downloadCsv).mockReset();
  set.mockClear();
  onEdit.mockReset();
  onPreview.mockReset();
});

afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount());
  document.body.innerHTML = '';
});

describe.each(['en', 'ar'] as const)('the review step, in %s', (locale) => {
  const w = () => messages[locale].fees.preview;

  it('opens with one sentence from the draft and the preview, in Latin digits', async () => {
    await mount(locale);
    const sentence = q('[data-review="sentence"]')?.textContent ?? '';
    expect(sentence).toContain('Cleaning');
    expect(sentence).toContain('1,240');
    expect(sentence).toContain('1,612');
    expect(sentence).toContain('412,000,000');
    expect(sentence).toContain('31/01/2027');
    expect(sentence).toMatch(/\d/);
    expect(sentence).not.toMatch(/[٠-٩]/);
    // A recurring notice says so at the end.
    expect(sentence).toContain(messages[locale].fees.preview.sentence.repeats.replace('{frequency}', '').trim().split(' ')[0]);
  });

  it('reads art. 109’s penalty back as the clerk chose it (BF-90)', async () => {
    const late = messages[locale].fees.latePenalty.review;
    await mount(locale, { ...NOTICE, lateFeeApplies: true, latePenaltyPercent: '3' });
    expect(q('[data-readout="late-penalty"]')?.textContent).toBe(late.rate.replace('{rate}', '3'));
  });

  it('reads an unticked penalty back as none', async () => {
    await mount(locale, { ...NOTICE, lateFeeApplies: false, latePenaltyPercent: '3' });
    expect(q('[data-readout="late-penalty"]')?.textContent).toBe(messages[locale].fees.latePenalty.review.none);
  });

  it('reads who pays back once, as the preset it is, not again as a bearer under the fee (BF-36)', async () => {
    await mount(locale);
    const labels = [...document.body.querySelectorAll('dt, [data-summary-label], span, p')].map((node) => node.textContent?.trim());
    expect(labels.filter((label) => label === messages[locale].fees.issueForm.payer.label)).toHaveLength(1);
    // The row that said it a second time, «الرسم مترتّب على», is gone.
    expect(text()).not.toContain(messages[locale].fees.issueForm.review.bearer);
  });

  it('reads who pays back under a flat fee aimed at units, and not under a flat fee to everyone (BF-77)', async () => {
    const label = messages[locale].fees.issueForm.payer.label;
    const said = () =>
      [...document.body.querySelectorAll('dt, [data-summary-label], span, p')].filter((node) => node.textContent?.trim() === label).length;
    // Aimed at a kind: the payer table decides who is liable, so the review says who pays.
    await mount(locale, { ...NOTICE, basis: 'FLAT', bearer: 'OWNER', categories: ['LAND'] });
    expect(said()).toBe(1);
    expect(text()).toContain(getLabels(locale).feePayerPreset.OWNER);
  });

  it('says nothing of who pays under a flat fee to everyone', async () => {
    const label = messages[locale].fees.issueForm.payer.label;
    await mount(locale, { ...NOTICE, basis: 'FLAT', categories: [...PROPERTY_KINDS] });
    expect([...document.body.querySelectorAll('dt, [data-summary-label], span, p')].filter((node) => node.textContent?.trim() === label)).toHaveLength(0);
  });

  it('isolates the bill’s name inside the sentence, so a name in the other script cannot reorder it', async () => {
    await mount(locale, { ...NOTICE, title: 'القيمة التأجيرية' });
    const sentence = q('[data-review="sentence"]')?.textContent ?? '';
    expect(sentence).toContain('⁨القيمة التأجيرية⁩');
  });

  it('shows one person’s charges as stacked blocks on a phone and a table beside them on a wide screen, both holding the same figures', async () => {
    await mount(locale);
    await click(buttonByLabel(w().payers.open.replace('{name}', 'Payer 1')));
    const block = q('[data-review="payer-charges"]')!;
    // The two layouts are both in the page and the stylesheet shows one (below / from `lg`): each carries the amount and why.
    expect(block.querySelectorAll('ul > li')).toHaveLength(2);
    expect(block.querySelectorAll('table tbody tr')).toHaveLength(2);
    for (const scope of [block.querySelector('ul')!, block.querySelector('table')!]) {
      expect(scope.textContent).toContain('100,000');
      expect(scope.textContent).toContain(w().roles.owner);
    }
  });

  it('pins the figures: people billed, units, revenue, and those reached but owing nothing', async () => {
    await mount(locale);
    const figures = text();
    for (const figure of ['1,240', '1,612', '60']) expect(figures).toContain(figure);
    expect(figures).toContain(w().unitsCharged);
    expect(figures).toContain(w().peopleNotBilled);
  });

  it('groups the money four ways under «التوزيع», every number the preview’s', async () => {
    await mount(locale);
    const distribution = q('[data-review="distribution"]')!;
    expect(distribution.querySelectorAll('table')).toHaveLength(5);
    const words = distribution.textContent ?? '';
    expect(words).toContain(w().roles.ownerOfEmpty);
    expect(words).toContain(w().distribution.unknown);
    // A zone is named by its label, and a parcel in no zone is «غير محدد».
    expect(words).toContain('Sector A');
    expect(words).not.toContain('SEC-A');
    expect(words).toContain('1,500');
    expect(words).toContain('112');
  });

  it('lets a group’s name wrap in its column, so at 360px it never runs into the figures beside it', async () => {
    await mount(locale);
    const names = [...q('[data-review="distribution"]')!.querySelectorAll('tbody tr td:first-child')];
    expect(names.length).toBeGreaterThan(0);
    for (const cell of names) expect(cell.className).toContain('whitespace-normal');
  });

  it('says the units charged as the preview counted them, not as the screen adds them up', async () => {
    // The breakdown rows add up to 1,612; the preview says 1,000, and that is what is shown.
    vi.mocked(previewFeeNotice).mockResolvedValue(result({ chargedUnits: 1_000 }));
    await mount(locale);
    expect(q('[data-review="sentence"]')?.textContent).toContain('1,000');
    expect(q('[data-review="sentence"]')?.textContent).not.toContain('1,612');
  });

  it('lists the people left out by reason, with their number', async () => {
    await mount(locale);
    const list = q('[data-review="not-billed"]')!;
    expect(list.textContent).toContain(w().notBilled.reason.EXEMPT);
    expect(list.textContent).toContain(w().notBilled.reason.UNASSESSABLE);
    expect(list.textContent).toContain('40');
  });

  it('lists the payers a page at a time, from the server, with the notice it previewed', async () => {
    await mount(locale);
    expect(text()).toContain('Payer 1');
    const [tenant, token, query] = vi.mocked(previewFeePayers).mock.calls[0]!;
    expect([tenant, token]).toEqual(['t', 'tok']);
    expect(query).toMatchObject({ limit: 15, offset: 0, notice: expect.objectContaining({ title: 'Cleaning', basis: 'PER_UNIT' }) });
    expect(text()).not.toContain('Payer 16');
    expect(text()).toContain('150');

    await click(buttonByLabel(messages[locale].table.next));
    expect(vi.mocked(previewFeePayers).mock.calls.at(-1)![2]).toMatchObject({ offset: 15, limit: 15 });
    expect(text()).toContain('Payer 16');
  });

  it('searches the payers by name on the server and goes back to the first page', async () => {
    await mount(locale);
    await click(buttonByLabel(messages[locale].table.next));
    const input = document.body.querySelector('[data-review="payers"] input[type="search"], [data-review="payers"] input') as HTMLInputElement;
    expect(input, 'the search box').toBeTruthy();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Payer 77');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await settled();
    expect(vi.mocked(previewFeePayers).mock.calls.at(-1)![2]).toMatchObject({ search: 'Payer 77', offset: 0 });
    expect(text()).toContain('Payer 77');
  });

  it('opens one person’s bill unit by unit under their row: the unit, the part, the money and why', async () => {
    await mount(locale);
    expect(previewFeePayerCharges).not.toHaveBeenCalled();
    await click(buttonByLabel(w().payers.open.replace('{name}', 'Payer 1')));
    const [, , notice, citizenId] = vi.mocked(previewFeePayerCharges).mock.calls[0]!;
    expect(citizenId).toBe(payer(1).citizenId);
    expect(notice).toMatchObject({ title: 'Cleaning' });
    const charges = q('[data-review="payer-charges"]')!.textContent ?? '';
    expect(charges).toContain('0101');
    expect(charges).toContain('1/3');
    expect(charges).toContain(w().payers.charge.partWhole);
    expect(charges).toContain('100,000');
    // Why a unit is theirs: the role and the unit's state.
    expect(charges).toContain(w().roles.owner);
  });

  it('says so when one person’s charges cannot be read, and reads them again on request', async () => {
    vi.mocked(previewFeePayerCharges).mockRejectedValueOnce(new Error('down'));
    await mount(locale);
    await click(buttonByLabel(w().payers.open.replace('{name}', 'Payer 1')));
    expect(text()).toContain(w().payers.chargesFailed);
    await click(buttonByLabel(w().payers.chargesRetry));
    expect(q('[data-review="payer-charges"]')).toBeTruthy();
  });

  it('keeps the list on screen when a page cannot be refreshed, and says so', async () => {
    await mount(locale);
    vi.mocked(previewFeePayers).mockRejectedValueOnce(new Error('down'));
    await click(buttonByLabel(messages[locale].table.next));
    expect(text()).toContain(w().payers.refreshFailed);
    // The rows read before are still there: a failed re-read takes nothing away (`readView`).
    expect(text()).toContain('Payer 1');
  });

  it('exports every payer as a file in one call, safe from a formula (BF-33a)', async () => {
    await mount(locale);
    await click(buttonByLabel(w().payers.export));
    expect(previewFeePayersExport).toHaveBeenCalledTimes(1);
    expect(vi.mocked(previewFeePayers).mock.calls.filter(([, , query]) => query.limit === 100)).toEqual([]);
    expect(vi.mocked(previewFeePayersExport).mock.calls[0]![2]).toMatchObject({ search: undefined });
    expect(downloadCsv).toHaveBeenCalledTimes(1);
    const [fileName, content] = vi.mocked(downloadCsv).mock.calls[0]!;
    expect(fileName).toBe(`${w().payers.fileName}.csv`);
    expect(content.split('\n').length).toBeGreaterThan(150);
    expect(content).toContain(`"'=SUM(A1)"`);
    expect(content).not.toMatch(/(^|\n)"=SUM/);
  });

  it('says the file could not be prepared when the call fails, and downloads nothing', async () => {
    await mount(locale);
    vi.mocked(previewFeePayersExport).mockRejectedValueOnce(new Error('down'));
    await click(buttonByLabel(w().payers.export));
    expect(text()).toContain(w().payers.exportFailed);
    expect(downloadCsv).not.toHaveBeenCalled();
  });

  it('says in the refusal own words that the list is too long for one file, and downloads nothing', async () => {
    await mount(locale);
    vi.mocked(previewFeePayersExport).mockRejectedValueOnce(
      new ApiRequestError(422, { code: 'FEE_PREVIEW_EXPORT_TOO_LARGE', message: 'x', params: { total: 25_000, max: 20_000 } } as never),
    );
    await click(buttonByLabel(w().payers.export));
    expect(text()).toMatch(/25[,.]?000/);
    expect(text()).not.toContain(w().payers.exportFailed);
    expect(downloadCsv).not.toHaveBeenCalled();
  });

  it('leaves the confirmations last, with the duplicates asked for by id', async () => {
    vi.mocked(previewFeeNotice).mockResolvedValue(
      result({
        duplicates: [
          { id: 'n1', title: 'Earlier', amount: 1, basis: 'PER_UNIT', bearer: 'OWNER', frequency: 'ANNUALLY', dueDate: '2027-01-31', issuedAt: '2026-12-01', billCount: 3, scopeUnreadable: false },
        ] as FeeNoticePreviewResult['duplicates'],
      }),
    );
    await mount(locale);
    const confirm = document.getElementById('fee-confirm-duplicates');
    expect(confirm).toBeTruthy();
    await click(confirm);
    expect(set).toHaveBeenCalledWith({ duplicatesConfirmed: ['n1'] });
    // Everything the clerk reads comes before what they confirm.
    const order = [...document.body.querySelectorAll('[data-review="payers"], #fee-confirm-duplicates')].map((node) => node.id || node.getAttribute('data-review'));
    expect(order).toEqual(['payers', 'fee-confirm-duplicates']);
  });

  it('says a notice that bills nobody bills nobody, and offers no file', async () => {
    vi.mocked(previewFeeNotice).mockResolvedValue(
      result({ people: { reached: 40, charged: 0, notBilled: 40, onlyAsCoOwner: 0, notBilledByReason: [{ reason: 'NOTHING_HELD', count: 40 }] }, billedCitizens: 0, expectedRevenue: 0 }),
    );
    vi.mocked(previewFeePayers).mockResolvedValue({ items: [], total: 0 });
    await mount(locale);
    expect(q('[data-review="sentence"]')?.textContent).toBe(w().sentence.none);
    expect(buttonByLabel(w().payers.export).disabled).toBe(true);
  });
});

describe.each(['en', 'ar'] as const)('«ما لا يُحتسب»: the units left out, by reason, in %s', (locale) => {
  const w = () => messages[locale].fees.preview;
  const reasonButton = (reason: string) => document.body.querySelector(`[data-left-out-reason="${reason}"] button`) as HTMLButtonElement;

  it('says each reason with its number of units, and reads no unit until one is opened', async () => {
    await mount(locale);
    const section = q('[data-review="left-out"]')!;
    for (const [reason, units] of [['EXEMPT', '4'], ['OUT_OF_SCOPE', '40'], ['NOT_BORNE', '12']] as const) {
      expect(section.querySelector(`[data-left-out-reason="${reason}"]`)?.textContent).toContain(w().leftOut.reason[reason]);
      expect(section.querySelector(`[data-left-out-reason="${reason}"]`)?.textContent).toContain(units);
    }
    expect(previewFeeLeftOut).not.toHaveBeenCalled();
  });

  it('opens a reason’s units from the server, with the notice it previewed, and names each unit’s parcel, type, area and state', async () => {
    await mount(locale);
    await click(reasonButton('OUT_OF_SCOPE'));
    const [tenant, token, query] = vi.mocked(previewFeeLeftOut).mock.calls[0]!;
    expect([tenant, token]).toEqual(['t', 'tok']);
    expect(query).toMatchObject({ reason: 'OUT_OF_SCOPE', limit: 15, offset: 0, notice: expect.objectContaining({ title: 'Cleaning' }) });
    const opened = document.body.querySelector('[data-left-out-reason="OUT_OF_SCOPE"]')!.textContent ?? '';
    expect(opened).toContain('0001');
    expect(opened).toContain('501');
    expect(opened).toContain(getLabels(locale).unitType.APARTMENT);
    expect(opened).toContain(getLabels(locale).unitStatus.VACANT);
    expect(opened).toContain('81');
    expect(opened).not.toContain('0016');
    // Closing it leaves the others alone.
    await click(reasonButton('OUT_OF_SCOPE'));
    expect(document.body.querySelector('[data-left-out-reason="OUT_OF_SCOPE"]')!.textContent).not.toContain('0001');
  });

  it('pages and searches a reason’s units on the server, and goes back to the first page on a search', async () => {
    await mount(locale);
    await click(reasonButton('OUT_OF_SCOPE'));
    const row = document.body.querySelector('[data-left-out-reason="OUT_OF_SCOPE"]')!;
    await click([...row.querySelectorAll('button')].find((button) => button.getAttribute('aria-label') === messages[locale].table.next) ?? null);
    expect(vi.mocked(previewFeeLeftOut).mock.calls.at(-1)![2]).toMatchObject({ offset: 15, limit: 15 });
    expect(row.textContent).toContain('0016');

    const input = row.querySelector('input') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '0033');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await settled();
    expect(vi.mocked(previewFeeLeftOut).mock.calls.at(-1)![2]).toMatchObject({ search: '0033', offset: 0 });
    expect(row.textContent).toContain('0033');
  });

  it('keeps two reasons open at once, each read for itself', async () => {
    await mount(locale);
    await click(reasonButton('EXEMPT'));
    await click(reasonButton('NOT_BORNE'));
    const reasons = vi.mocked(previewFeeLeftOut).mock.calls.map(([, , query]) => query.reason);
    expect(reasons).toEqual(expect.arrayContaining(['EXEMPT', 'NOT_BORNE']));
    expect(document.body.querySelector('[data-left-out-reason="EXEMPT"]')!.textContent).toContain('0004');
    expect(document.body.querySelector('[data-left-out-reason="NOT_BORNE"]')!.textContent).toContain('0012');
  });

  it('keeps the units on screen when a page cannot be refreshed, and says so', async () => {
    await mount(locale);
    await click(reasonButton('OUT_OF_SCOPE'));
    vi.mocked(previewFeeLeftOut).mockRejectedValueOnce(new Error('down'));
    const row = document.body.querySelector('[data-left-out-reason="OUT_OF_SCOPE"]')!;
    await click([...row.querySelectorAll('button')].find((button) => button.getAttribute('aria-label') === messages[locale].table.next) ?? null);
    expect(row.textContent).toContain(w().leftOut.refreshFailed);
    expect(row.textContent).toContain('0001');
  });

  it('says how many files the residence filter left out, and still names the types the table does not price', async () => {
    vi.mocked(previewFeeNotice).mockResolvedValue(
      result({
        notCharged: { ...result().notCharged, residenceLeftOut: 3, outsideTableUnits: 6 },
        outsideTable: [{ unitType: 'SHOP', count: 6 }],
      }),
    );
    await mount(locale);
    const section = q('[data-review="left-out"]')!.textContent ?? '';
    expect(section).toContain('3');
    expect(section).toContain(getLabels(locale).unitType.SHOP);
  });

  it('names a municipality type by its own name, in the table and among the units the table does not price (per-type brackets)', async () => {
    const mosque = typeRefOf({ id: '3f2b8c1e-5d4a-4e6b-9a7c-1b2d3e4f5a6b', baseType: 'OFFICE', nameAr: 'مسجد', nameEn: 'Mosque' });
    vi.mocked(previewFeeNotice).mockResolvedValue(
      result({
        notCharged: { ...result().notCharged, outsideTableUnits: 7 },
        // Mosques whose table stops short of their area (a type with a table of its own is never priced as its base), and offices nobody typed.
        outsideTable: [
          { unitType: 'OFFICE', unitTypeId: mosque.id, count: 5 },
          { unitType: 'OFFICE', unitTypeId: null, count: 2 },
        ],
      }),
    );
    const tiered: NoticeDraft = {
      ...NOTICE,
      basis: 'TIERED_AREA',
      amount: '',
      matrixBrackets: [
        { ...emptyBracket(), touched: true, code: 'M', labelAr: 'مساجد', unitTypes: [], types: [mosque], minArea: '0', maxArea: '', amount: '700,000' },
      ],
    };
    await mount(locale, tiered);
    const brackets = [...document.body.querySelectorAll('table')].find((table) => table.textContent?.includes('مساجد'));
    expect(brackets?.textContent).toContain(unitTypeName(mosque, locale));
    const outside = [...document.body.querySelectorAll('[data-review="left-out"] li')].map((line) => line.textContent ?? '');
    const mosques = outside.find((line) => line.includes(unitTypeName(mosque, locale)));
    expect(mosques, 'the line for the mosques').toBeTruthy();
    expect(mosques).toContain('5');
    // The offices nobody typed are still the base's name.
    expect(outside.some((line) => line.includes(getLabels(locale).unitType.OFFICE) && line.includes('2'))).toBe(true);
  });

  it('draws nothing when no unit is left out and no file either', async () => {
    vi.mocked(previewFeeNotice).mockResolvedValue(result({ leftOut: [], notCharged: { ...result().notCharged, residenceLeftOut: 0 } }));
    await mount(locale);
    expect(q('[data-review="left-out"]')).toBeNull();
  });
});

describe('the review of a flat notice', () => {
  it('says its sentence without units and draws no distribution, which has no unit to group', async () => {
    vi.mocked(previewFeeNotice).mockResolvedValue(
      result({ chargedUnits: null, breakdowns: { byRole: [], byUnitType: [], byPropertyKind: [], byState: [], byZone: [] } }),
    );
    await mount('en', { ...NOTICE, basis: 'FLAT' });
    expect(q('[data-review="sentence"]')?.textContent).not.toMatch(/unit/);
    expect(q('[data-review="distribution"]')).toBeNull();
  });
});
