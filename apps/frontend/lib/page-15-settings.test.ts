// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiRequestError, getMunicipalitySettings, importCadastre, updateMunicipalitySettings } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import SettingsPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/settings/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-15 (cleanup sprint, 2026-12-01), part 3: the net under «إعدادات البلدية», written against the page before its
  reads, its words and the finance section moved. It mounts the real page in both languages on each of its three tabs
  and pins every heading and label, the values the forms are seeded with, the unsaved-changes row, a save and what it
  sends, a refused value, the crest's and the cadastre file's checks, and the cadastre import's result. «معامل السقوف»
  is stood in for: it has its own tests.

  The test runner's React is 18.3, which has no `use`; the test stands one in that reads already-resolved params.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, use: (resolved: { __value: unknown }) => resolved.__value };
});
// Stable across renders, as Next's router is; the open tab is set by each test before it mounts.
const nav = vi.hoisted(() => ({
  router: { push: () => {}, replace: () => {}, back: () => {}, prefetch: () => {} },
  search: new URLSearchParams(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/t/ar/a/settings',
  useSearchParams: () => nav.search,
}));
/** The signed-in role: the manager unless a case says otherwise (the late-penalty rate is the manager's, BF-90). */
const session = vi.hoisted(() => ({ role: 'SUPER_ADMIN', viewerRole: 'SUPER_ADMIN' }));
vi.mock('@/lib/use-staff-session', () => ({
  useStaffSession: () => ({ token: 'tok', user: { id: 'me', role: session.role, name: 'Rima' } }),
  useStaffRole: () => session.viewerRole,
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getMunicipalitySettings: vi.fn(),
  updateMunicipalitySettings: vi.fn(),
  importCadastre: vi.fn(),
}));
vi.mock('@/components/admin/unit-levels', () => ({ LevelFactorsEditor: () => null }));

const SETTINGS = {
  contactPhone: '07 123 456',
  whatsappNumber: '70 123 456',
  cashOfficeHours: '08:00–14:00',
  cashOfficeAddress: 'Main square',
  nameAr: 'بلدية البازورية',
  nameEn: 'Bazourieh',
  contactEmail: 'info@example.org',
  website: 'https://example.org',
  governorate: 'الجنوب',
  district: 'صور',
  town: 'البازورية',
  councilDecisionRef: '',
  logoDataUri: 'data:image/png;base64,AAAA',
  whishMoneyNumber: '76 000 000',
  defaultFeeFrequency: 'ANNUALLY',
  defaultDueDays: 30,
  priceDisplay: 'compact',
  defaultRatePercent: 0,
  baseCurrency: 'LBP',
  secondaryCurrency: 'USD',
  exchangeRate: 89500,
  exchangeRateUpdatedAt: '2026-11-01T08:00:00.000Z',
  urgentExpenseCeilingLbp: null,
  urgentExpenseCeilingUsd: 500,
  salaryUrgentCeilingLbp: null,
  salaryUrgentCeilingUsd: null,
  exchangeRateTolerancePercent: 2,
  largeExchangeThreshold: 1000,
  latePenaltyPercent: 2.5,
  levelFactors: { '1': 1 },
};

let container: HTMLDivElement;
let root: Root;

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function mount(locale: 'ar' | 'en', tab?: 'finance' | 'cadastre'): Promise<QueryClient> {
  nav.search = new URLSearchParams(tab ? `tab=${tab}` : '');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const params = Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale, adminPath: 'a' } });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(
            ToastProvider,
            null,
            createElement(TooltipProvider, null, createElement(SettingsPage, { params: params as never })),
          ),
        ),
      }),
    );
  });
  await settle();
  return client;
}

const text = () => document.body.textContent ?? '';
const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const button = (name: string) =>
  [...document.body.querySelectorAll('button')].find((node) => node.textContent?.trim() === name);
async function press(name: string): Promise<void> {
  const target = button(name);
  expect(target, name).toBeTruthy();
  await act(async () => target!.click());
  await settle();
}
async function type(id: string, value: string): Promise<void> {
  const input = field(id);
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setValue.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function choose(file: File): Promise<void> {
  const input = document.body.querySelector('input[type="file"]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle();
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(getMunicipalitySettings).mockReset().mockResolvedValue(SETTINGS as never);
  vi.mocked(updateMunicipalitySettings).mockReset().mockImplementation(
    async (_tenant, _token, input) => ({ ...SETTINGS, ...input }) as never,
  );
  vi.mocked(importCadastre).mockReset();
  session.role = 'SUPER_ADMIN';
  session.viewerRole = 'SUPER_ADMIN';
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

const WORDS = {
  ar: {
    shell: ['أمان الحساب الشخصي', 'الملف الشخصي للبلدية', 'المالية', 'السجل العقاري'],
    profile: [
      'الاسم والشعار وبيانات التواصل التي يظهرها البوابة للمواطنين.', 'هوية البلدية', 'اسم البلدية (عربي)',
      'اسم البلدية (إنكليزي)', 'بيانات التواصل', 'الهاتف', 'واتساب', 'البريد الإلكتروني', 'الموقع الإلكتروني',
      'الموقع الإداري', 'المحافظة', 'القضاء', 'البلدة', 'قرار المجلس البلدي لاعتماد الترقيم', 'دوام المكتب',
      'ساعات الدوام', 'عنوان المكتب', 'الشعار الرسمي', 'PNG أو SVG أو JPG — حتى ٥٠٠ كيلوبايت.', 'إزالة',
      'استبدال أو اسحب الملف إلى هنا', 'يظهر في ترويسة البوابة وعلى المستندات المطبوعة.', 'حفظ التغييرات',
    ],
    placeholders: { 'council-decision-ref': 'قرار رقم ١٢ تاريخ ٢٠٢٦/٠٣/١٤', 'office-hours': 'الاثنين–الجمعة، ٨:٠٠–١٤:٠٠', 'office-address': 'الطابق الأول، مبنى البلدية، الساحة العامة' },
    unsaved: ['لديك تغييرات غير محفوظة.', 'تراجع'],
    discard: 'تراجع',
    save: 'حفظ التغييرات',
    saved: 'تم حفظ الإعدادات.',
    notImage: 'الملف ليس صورة.',
    logoAlt: 'شعار البلدية',
    finance: [
      'القيم الافتراضية للفواتير الجديدة، ونسبة الرسم، وإدارة العملات.', 'الإعدادات الافتراضية', 'مهلة السداد (أيام)',
      'عرض المبالغ', 'العملات وسعر الصرف', 'العملة الأساسية', 'العملة الثانوية', 'سعر الصرف', 'المعادلة',
      'الدفع عبر Whish Money', 'رقم Whish Money', 'ليرة لبنانية (ل.ل)', 'دولار أميركي ($)', 'مختصر (١.٢٥ مليون ل.ل)',
      ar.settings.urgentCeiling.heading, ar.settings.salaryCeiling.heading, ar.finance.exchangeRules.tolerance,
    ],
    badDueDays: 'مهلة السداد يجب أن تكون عدداً صحيحاً بين 0 و365 يوماً.',
    cadastre: [
      'حدود العقارات', 'ملف GeoJSON الذي ترسم منه الخريطة العقارات وخطوط الحدود.', 'الاستيراد يستبدل طبقة العقارات بالكامل',
      'يصبح الملف الجديد هو حدود عقارات البلدية', 'اختر ملف GeoJSON أو اسحبه إلى هنا', '.geojson أو .json — مضلّعات العقارات وخطوط الحدود.',
    ],
    wrongFormat: 'الملف ليس بصيغة .geojson أو .json.',
    imported: ['تم استيراد السجل العقاري', 'عقارات مستوردة', 'خطوط حدودية', 'تم تجاوزها', '4,000', '120', 'افتح الخريطة من جديد لرؤية الطبقة المحدّثة.'],
  },
  en: {
    shell: ['My Account & Security', 'Municipality profile', 'Finance', 'Cadastre'],
    profile: [
      'The name, logo, and contact details the portal shows to citizens.', 'Identity', 'Municipality name (Arabic)',
      'Municipality name (English)', 'Contact details', 'Phone', 'WhatsApp', 'Email', 'Website', 'Administrative location',
      'Governorate', 'District', 'Town', 'Council decision adopting the numbering', 'Office hours', 'Opening hours',
      'Office address', 'Official logo', 'PNG, SVG, or JPG — up to 500 KB.', 'Remove', 'Replace or drag and drop',
      'Appears in the portal header and on printed documents.', 'Save changes',
    ],
    placeholders: { 'council-decision-ref': 'Decision no. 12 dated 14/03/2026', 'office-hours': 'Mon–Fri, 08:00–14:00', 'office-address': 'First floor, municipality building, main square' },
    unsaved: ['You have unsaved changes.', 'Discard'],
    discard: 'Discard',
    save: 'Save changes',
    saved: 'Settings saved.',
    notImage: 'That file is not an image.',
    logoAlt: 'Municipality logo',
    finance: [
      'Defaults for new invoices, the standard fee rate, and currency management.', 'Default settings',
      'Payment term (days)', 'Amount display', 'Currencies and exchange rate', 'Base currency', 'Secondary currency',
      'Exchange rate', 'Equivalent', 'Whish Money payments', 'Whish Money number', 'Lebanese pound (LBP)',
      'US dollar (USD)', 'Compact (1.25M LBP)', en.settings.urgentCeiling.heading, en.settings.salaryCeiling.heading,
      en.finance.exchangeRules.tolerance,
    ],
    badDueDays: 'The payment term must be a whole number between 0 and 365 days.',
    cadastre: [
      'Parcel geometry', 'The GeoJSON the map draws parcels and boundary lines from.', 'Importing replaces the whole parcel layer',
      "The new file becomes the municipality's parcel geometry", 'Choose a GeoJSON file or drag and drop',
      '.geojson or .json — parcel polygons and boundary lines.',
    ],
    wrongFormat: 'That file is not a .geojson or .json file.',
    imported: ['Cadastre imported', 'Parcels imported', 'Boundary lines', 'Skipped as invalid', '4,000', '120', 'Reopen the map to see the new layer.'],
  },
} as const;

describe('«إعدادات البلدية», in both languages (the net)', () => {
  it.each(['ar', 'en'] as const)('the profile: its words, its seeded values, an edit, a save, in %s', async (locale) => {
    const words = WORDS[locale];
    await mount(locale);
    expect(getMunicipalitySettings).toHaveBeenCalledWith('t', 'tok', { includeLogo: true });
    for (const phrase of [...words.shell, ...words.profile]) expect(text(), phrase).toContain(phrase);
    for (const [id, placeholder] of Object.entries(words.placeholders)) expect(field(id).placeholder, id).toBe(placeholder);
    expect(field('name-ar').value).toBe('بلدية البازورية');
    expect(field('phone').value).toBe('07 123 456');
    expect((document.body.querySelector('img') as HTMLImageElement).alt).toBe(words.logoAlt);
    expect(text()).not.toContain(words.unsaved[0]);

    await type('town', 'البازورية الجديدة');
    for (const phrase of words.unsaved) expect(text(), phrase).toContain(phrase);
    await press(words.discard);
    expect(field('town').value).toBe('البازورية');

    await type('website', 'https://bazourieh.example.org');
    await press(words.save);
    expect(updateMunicipalitySettings).toHaveBeenCalledTimes(1);
    expect(vi.mocked(updateMunicipalitySettings).mock.calls[0][2]).toMatchObject({
      website: 'https://bazourieh.example.org',
      nameAr: 'بلدية البازورية',
    });
    expect(text()).toContain(words.saved);
    expect(text()).not.toContain(words.unsaved[0]);

    await choose(new File(['x'], 'notes.txt', { type: 'text/plain' }));
    expect(text()).toContain(words.notImage);
  });

  it.each(['ar', 'en'] as const)('finance: its words, its seeded values, a refused term, a save, in %s', async (locale) => {
    const words = WORDS[locale];
    await mount(locale, 'finance');
    expect(getMunicipalitySettings).toHaveBeenCalledWith('t', 'tok');
    for (const phrase of words.finance) expect(text(), phrase).toContain(phrase);
    expect(field('due-days').value).toBe('30');
    expect(field('exchange-rate').value).toBe('89500');
    expect(field('conversion-preview').value).toBe('11.17');
    expect(field('whish-number').value).toBe('76 000 000');

    await type('due-days', '400');
    expect(text()).toContain(words.badDueDays);
    await type('due-days', '45');
    expect(text()).not.toContain(words.badDueDays);
    await press(words.save);
    expect(updateMunicipalitySettings).toHaveBeenCalledTimes(1);
    expect(vi.mocked(updateMunicipalitySettings).mock.calls[0][2]).toMatchObject({
      defaultDueDays: 45,
      baseCurrency: 'LBP',
      secondaryCurrency: 'USD',
      exchangeRate: 89500,
      exchangeRateTolerancePercent: 2,
      largeExchangeThreshold: 1000,
    });
    // A save about something else never writes art. 109's rate.
    expect(vi.mocked(updateMunicipalitySettings).mock.calls[0][2]).not.toHaveProperty('latePenaltyPercent');
    expect(text()).toContain(words.saved);
  });

  it.each(['ar', 'en'] as const)('finance: the manager changes art. 109’s rate, and a wrong one is refused, in %s', async (locale) => {
    const messages = locale === 'ar' ? ar : en;
    await mount(locale, 'finance');
    expect(text()).toContain(messages.settings.latePenalty.label);
    expect(text()).toContain(messages.settings.latePenalty.hint);
    expect(field('late-penalty-percent').value).toBe('2.5');
    expect(field('late-penalty-percent').readOnly).toBe(false);

    await type('late-penalty-percent', '120');
    expect(text()).toContain(messages.settings.latePenalty.invalid);
    await press(WORDS[locale].save);
    expect(updateMunicipalitySettings).not.toHaveBeenCalled();

    await type('late-penalty-percent', '3');
    await press(WORDS[locale].save);
    expect(vi.mocked(updateMunicipalitySettings).mock.calls[0][2]).toMatchObject({ latePenaltyPercent: 3 });
  });

  // The page is the manager's today (SETTINGS_ROLES); the section's own check is held through the role it reads.
  it('finance: anyone but the manager reads the rate and sends nothing for it', async () => {
    session.viewerRole = 'ACCOUNTANT';
    await mount('en', 'finance');
    expect(field('late-penalty-percent').value).toBe('2.5');
    expect(field('late-penalty-percent').readOnly).toBe(true);
    expect(text()).toContain(en.settings.latePenalty.managerOnly);
    await type('due-days', '45');
    await press(WORDS.en.save);
    expect(vi.mocked(updateMunicipalitySettings).mock.calls[0][2]).not.toHaveProperty('latePenaltyPercent');
  });

  it.each(['ar', 'en'] as const)('the cadastre: its words, a wrong file, an import, in %s', async (locale) => {
    const words = WORDS[locale];
    vi.mocked(importCadastre).mockResolvedValue({ parcelsImported: 4000, linesImported: 120, parcelsSkipped: 0 } as never);
    await mount(locale, 'cadastre');
    for (const phrase of words.cadastre) expect(text(), phrase).toContain(phrase);

    await choose(new File(['x'], 'parcels.csv', { type: 'text/csv' }));
    expect(text()).toContain(words.wrongFormat);
    expect(importCadastre).not.toHaveBeenCalled();

    await choose(new File(['{}'], 'parcels.geojson', { type: 'application/geo+json' }));
    expect(importCadastre).toHaveBeenCalledTimes(1);
    for (const phrase of words.imported) expect(text(), phrase).toContain(phrase);
  });
});

describe('«إعدادات البلدية»’s contract (PAGE-15)', () => {
  const ARABIC = /[؀-ۿ]/;
  const offline = () => new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'تعذّر الاتصال.' } as never);

  it.each([undefined, 'finance', 'cadastre'] as const)('says nothing in Arabic on /en/ (tab %s), the seeded values aside', async (tab) => {
    vi.mocked(getMunicipalitySettings).mockResolvedValue({ ...SETTINGS, nameAr: '', governorate: '', district: '', town: '' } as never);
    await mount('en', tab);
    expect(text()).not.toMatch(ARABIC);
    const words = [...document.body.querySelectorAll('[aria-label], [placeholder], [alt]')].flatMap((node) =>
      ['aria-label', 'placeholder', 'alt'].map((name) => node.getAttribute(name) ?? ''),
    );
    expect(words.join(' ')).not.toMatch(ARABIC);
  });

  it.each([
    ['ar', undefined, 'name-ar'],
    ['en', 'finance', 'due-days'],
  ] as const)('a failed first read is said with a retry, not an empty form (%s, %s)', async (locale, tab, firstField) => {
    vi.mocked(getMunicipalitySettings).mockRejectedValueOnce(offline());
    await mount(locale, tab);
    expect(field(firstField)).toBeNull();
    expect(button(WORDS[locale].save)).toBeUndefined();

    await press((locale === 'en' ? en : ar).settings.common.retry);
    expect(field(firstField)).not.toBeNull();
    expect(field(firstField).value).toBe(tab === 'finance' ? '30' : 'بلدية البازورية');
  });

  it('a failed re-read keeps the form and what was typed in it, and says so', async () => {
    const client = await mount('en');
    await type('town', 'Bazourieh Jdideh');
    vi.mocked(getMunicipalitySettings).mockRejectedValue(offline());
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['municipality-settings', 't'] });
    });
    await settle();
    expect(field('town').value).toBe('Bazourieh Jdideh');
    expect(text()).toContain(en.settings.common.loadError);
    expect(text()).toContain(WORDS.en.unsaved[0]);
  });

  it('a re-read that answers never overwrites what is being typed', async () => {
    const client = await mount('en', 'finance');
    await type('due-days', '60');
    vi.mocked(getMunicipalitySettings).mockResolvedValue({ ...SETTINGS, defaultDueDays: 15, whishMoneyNumber: '71 111 111' } as never);
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['municipality-settings', 't'] });
    });
    await settle();
    expect(getMunicipalitySettings).toHaveBeenCalledTimes(2);
    expect(field('due-days').value).toBe('60');
    expect(field('whish-number').value).toBe('76 000 000');
  });

  it('a save becomes what every screen reads, under the key they share', async () => {
    const client = await mount('en', 'finance');
    client.setQueryData(['municipality-settings', 't', 'logo'], SETTINGS);
    await type('due-days', '45');
    await press('Save changes');
    expect(client.getQueryData<{ defaultDueDays: number }>(['municipality-settings', 't'])?.defaultDueDays).toBe(45);
    expect(client.getQueryState(['municipality-settings', 't'])?.isInvalidated).toBe(false);
    // The profile's copy, with the crest, is marked stale and read again when it next opens.
    expect(client.getQueryState(['municipality-settings', 't', 'logo'])?.isInvalidated).toBe(true);
    expect(getMunicipalitySettings).toHaveBeenCalledTimes(1);
  });
});
