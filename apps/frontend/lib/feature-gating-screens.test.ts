import { FEATURE_KEYS, type FeatureKey } from '@mechanization/shared-schemas';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FEATURE_PATTERNS, featureOfPath, featureOffForPath } from '@/components/admin/nav';

/**
 * The cross-feature spots of D3-201: a screen of one feature that draws a link, a tab, a panel or an action that belongs to
 * another. `lib/nav-features.test.ts` covers the rows and the pages; this covers what sits inside a page. The addresses
 * are behaviour (`featureOfPath`); the screens are read as source, as `lib/nav-02-06-07.test.ts` reads its pages, because
 * each one needs the whole staff shell to mount and what has to hold is small: the hook that asks, and what it guards.
 */
const BASE = '/albazourieh/ar/admin';
const without = (key: FeatureKey): FeatureKey[] => FEATURE_KEYS.filter((other) => other !== key);
const FRONTEND = join(__dirname, '..');
const read = (path: string): string => readFileSync(join(FRONTEND, path), 'utf8').replace(/\r\n/g, '\n');
const PROTECTED = 'app/[tenant]/[locale]/[adminPath]/(protected)';

describe('the addresses a row’s prefix cannot place', () => {
  it('puts a bill’s cash page under Fees, whatever the citizen file around it is', () => {
    expect(featureOfPath(`${BASE}/citizens/abc/payments/def`, BASE)).toBe('fees');
    expect(featureOffForPath(`${BASE}/citizens/abc/payments/def`, BASE, without('fees'))).toBe(true);
    expect(featureOffForPath(`${BASE}/citizens/abc/payments/def`, BASE, FEATURE_KEYS)).toBe(false);
    expect(featureOffForPath(`${BASE}/citizens/abc/payments/def`, BASE, null)).toBe(false);
  });

  it('puts an inspector’s payouts under the Treasury and their profile where its row says', () => {
    expect(featureOfPath(`${BASE}/inspector/profile/abc/payouts`, BASE)).toBe('treasury');
    expect(featureOffForPath(`${BASE}/inspector/profile/abc/payouts`, BASE, without('treasury'))).toBe(true);
    expect(featureOfPath(`${BASE}/inspector/profile/abc/payouts`, BASE)).not.toBe(featureOfPath(`${BASE}/inspector/profile/abc`, BASE));
  });

  it('leaves the citizen file itself, and its edit and properties pages, to the register', () => {
    for (const path of ['/citizens/abc', '/citizens/abc/edit', '/citizens/abc/properties']) {
      expect(featureOfPath(`${BASE}${path}`, BASE), path).toBe('core');
      expect(featureOffForPath(`${BASE}${path}`, BASE, [])).toBe(false);
    }
  });

  it('matches an id of any shape, and only a whole segment', () => {
    expect(featureOfPath(`${BASE}/citizens/00000000-0000-4000-8000-000000000001/payments/x/`, BASE)).toBe('fees');
    expect(FEATURE_PATTERNS.some((entry) => entry.pattern.test('/citizens/abc/paymentsx'))).toBe(false);
    expect(FEATURE_PATTERNS.some((entry) => entry.pattern.test('/citizens//payments'))).toBe(false);
  });
});

describe('the screens ask before they draw another feature’s part', () => {
  const settings = read(`${PROTECTED}/settings/page.tsx`);
  const finance = read('components/admin/settings/finance-section.tsx');
  const fileActions = read('components/admin/citizen-file/file-header-actions.tsx');
  const propertyBlock = read('components/admin/citizen-properties/property-block.tsx');
  const drawer = read('components/admin/building-unit-matrix-drawer.tsx');
  // The full-page matrix: the view reads the switches, and hands them to the selected unit’s panel (FX-18) that draws by them.
  const matrixView = read('components/admin/building-unit-matrix-view.tsx');
  const view = `${matrixView}
${read('components/admin/units/unit-action-panel.tsx')}`;
  const forms = read('components/admin/building-unit-forms.tsx');
  const header = read('components/admin/admin-header.tsx');
  const audit = read('components/admin/audit-entry.tsx');
  const staff = read(`${PROTECTED}/staff/page.tsx`);
  const inspector = read('components/admin/inspector-profile-detail.tsx');

  it('the settings page draws the cadastre tab only with Cadastre, and falls back to the profile', () => {
    expect(settings).toMatch(/\{ id: 'cadastre', icon: MapIcon, feature: 'cadastre' \}/);
    expect(settings).toMatch(/const cadastreShown = useFeatureShown\('cadastre'\)/);
    expect(settings).toMatch(/section\.feature !== 'cadastre' \|\| cadastreShown/);
    expect(settings).toMatch(/sections\.some\(\(section\) => section\.id === requested\) \? requested : 'profile'/);
    expect(settings).toMatch(/items=\{sections\.map\(/);
    // The tab bar is the filtered list, never the full one.
    expect(settings).not.toMatch(/items=\{SECTIONS\.map\(/);
  });

  it('settings › المالية draws the treasury’s ceilings with Treasury, and Whish and the roofs’ factors with Fees', () => {
    expect(finance).toMatch(/const treasuryShown = useFeatureShown\('treasury'\)/);
    expect(finance).toMatch(/const feesShown = useFeatureShown\('fees'\)/);
    expect(finance).toMatch(/\{treasuryShown \? \(\s*<>\s*\{\/\*\s*The manager's limit on the accountant's art\. 35 path/);
    expect(finance).toMatch(/\{feesShown \? \(\s*<FieldGroup icon=\{Smartphone\}/);
    expect(finance).toMatch(/\{feesShown \? \(\s*<SettingsCard icon=\{Layers\}/);
  });

  it('the citizen file links the map only with Cadastre', () => {
    expect(fileActions).toMatch(/const cadastreShown = useFeatureShown\('cadastre'\)/);
    expect(fileActions).toMatch(/\{cadastreShown \? \(\s*<Link\s+href=\{locatedProperty/);
  });

  it('a property card links the map with Cadastre and the building’s matrix with Buildings, and no empty footer', () => {
    expect(propertyBlock).toMatch(/const cadastreShown = useFeatureShown\('cadastre'\)/);
    expect(propertyBlock).toMatch(/const buildingsShown = useFeatureShown\('buildings'\)/);
    expect(propertyBlock).toMatch(/\{cadastreShown && property\.latitude != null \? \(/);
    expect(propertyBlock).toMatch(/\{buildingsShown && property\.buildingId \? \(/);
    expect(propertyBlock).toMatch(
      /\(buildingsShown && property\.buildingId\) \|\| actions\.length > 0 \|\| \(cadastreShown && property\.latitude != null\)/,
    );
  });

  // The unit panel is the one place the matrix and the cases drawer draw a unit's actions (FX-31), so it is the one asked.
  it('the unit panel opens a follow-up case with Cases and shows the exemption and the owners’ split with Fees', () => {
    const source = view;
    expect(source).toMatch(/const casesShown = useFeatureShown\('cases'\)/);
    expect(source).toMatch(/const feesShown = useFeatureShown\('fees'\)/);
    expect(source).toMatch(/\{casesShown \? \(\s*<Button\s[^]*?فتح حالة متابعة[^]*?<\/Button>\s*\) : null\}/);
    expect(source).toMatch(/\{casesShown && action === 'case' \? \(\s*<CaseForm/);
    expect(source).toMatch(/\{feesShown \? \(\s*<FeeExemptionPanel/);
    expect(source).toMatch(/\{feesShown && showsOwnerBilling\(selectedUnit\) \? \(/);
  });

  it.each([
    ['the full-page matrix', matrixView],
    ['the drawer', drawer],
  ])('%s reads both switches and hands them to the unit panel that draws by them', (_name, source) => {
    expect(source).toMatch(/const casesShown = useFeatureShown\('cases'\)/);
    expect(source).toMatch(/const feesShown = useFeatureShown\('fees'\)/);
    expect(source).toMatch(/casesShown={casesShown}/);
    expect(source).toMatch(/feesShown={feesShown}/);
  });

  it('a visit asks for a follow-up date, and so opens a case, only with Cases', () => {
    expect(forms).toMatch(/const casesShown = useFeatureShown\('cases'\)/);
    expect(forms).toMatch(/const followUp = casesShown \? FOLLOW_UP_CASE\[outcome\] : undefined;/);
    // The date sent follows the same switch, so a date typed before the switch flipped opens no case.
    expect(forms).toMatch(/revisitAt: followUp \? revisitAt : ''/);
  });

  it('the header mounts the notifications bell, whose work is payments to review, only with Fees', () => {
    expect(header).toMatch(/const feesShown = useFeatureShown\('fees'\)/);
    expect(header).toMatch(/\{feesShown \? \(\s*<NotificationsBell/);
  });

  it('the audit trail names a target but links it only when its page is on', () => {
    expect(audit).toMatch(/const features = enabledFeaturesOf\(useTenantFeatures\(\)\)/);
    expect(audit).toMatch(/!featureOffForPath\(linked\.split\('\?'\)\[0\]!, base, features\)/);
    expect(audit).toMatch(/const href = linked !== null && /);
  });

  it('the staff directory offers a salary and a commission only with the Treasury', () => {
    expect(staff).toMatch(/const treasuryShown = useFeatureShown\('treasury'\)/);
    expect(staff).toMatch(/const canPaySalary = treasuryShown && hasRole\(TREASURY_WORK_ROLES, role\)/);
    expect(staff).toMatch(/const canPayCommission = treasuryShown && role === 'SUPER_ADMIN'/);
  });

  it('the sector lists are read, and the sector filters and the export’s zone scope drawn, only with Cadastre', () => {
    const ledger = read(`${PROTECTED}/buildings/page.tsx`);
    const filterBar = read('components/admin/buildings/building-filter-bar.tsx');
    const cases = read(`${PROTECTED}/cases/page.tsx`);
    const exportDialog = read('components/admin/arrears/export-template-dialog.tsx');
    for (const source of [ledger, cases]) {
      expect(source).toMatch(/const cadastreShown = useFeatureShown\('cadastre'\)/);
      expect(source).toMatch(/reference: true,\s*enabled: cadastreShown,/);
    }
    expect(ledger).toMatch(/sectorShown=\{cadastreShown\}/);
    expect(filterBar).toMatch(/\{sectorShown \? \(\s*<FilterSelect\s+label=\{t\('sector'\)\}/);
    expect(cases).toMatch(/\{cadastreShown \? \(\s*<FilterSelect\s+label=\{t\('sector'\)\}/);
    expect(exportDialog).toMatch(/const scope: Scope = cadastreShown \? chosenScope : 'BUILDING'/);
    expect(exportDialog).toMatch(/reference: true,\s*enabled: cadastreShown,/);
    expect(exportDialog).toMatch(/\{cadastreShown \? \(\s*<SegmentedControl/);
  });

  it('the unit drawer’s subtitle names the sector only with Cadastre', () => {
    expect(drawer).toMatch(/const cadastreShown = useFeatureShown\('cadastre'\)/);
    expect(drawer).toMatch(/cadastreShown \? building\.zoneName : null,/);
  });

  it('the building’s own reads are pinned by lib/building-editor-dom.test.ts, which mounts it with Cadastre off', () => {
    expect(read('components/admin/building-editor/use-building-load.ts')).toMatch(/if \(!cadastreShown\) return;/);
    expect(read('components/admin/building-editor/use-parcel-lookup.ts')).toMatch(/cadastreShown \? loadParcelOutlines\(tenant, token\) : Promise\.resolve\(null\)/);
  });

  it('an inspector’s profile draws the payments, the payouts tab and what is owed only with the Treasury', () => {
    expect(inspector).toMatch(/const treasuryShown = useFeatureShown\('treasury'\)/);
    expect(inspector).toMatch(/const activeTab = treasuryShown \|\| requestedTab !== 'payouts' \? requestedTab : 'registrations'/);
    expect(inspector).toMatch(/treasuryShown \? \(\s*<div className="flex items-center gap-2">/);
    expect(inspector).toMatch(/\{treasuryShown \? \(\s*<StatItem\s+label=\{t\('paid'\)\}/);
    expect(inspector).toMatch(/\{treasuryShown && \(data\.overpaidBalance \?\? 0\) > 0 \? \(/);
    expect(inspector).toMatch(/\) : treasuryShown \? \(\s*<StatItem label=\{t\('pending'\)\}/);
    expect(inspector).toMatch(/\{treasuryShown \? \(\s*<TabsTrigger value="payouts">/);
    expect(inspector).toMatch(/\{treasuryShown \? \(\s*<InspectorPayoutDialog/);
  });
});
