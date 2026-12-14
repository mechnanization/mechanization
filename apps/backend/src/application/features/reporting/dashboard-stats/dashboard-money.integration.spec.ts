import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Client } from 'pg';
import { municipalToday, type DashboardTreasuryStats } from '@mechanization/shared-schemas';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { tenantTestClient } from '../../../../infrastructure/prisma/tenant-test-client';
import { addDaysToDay } from '../../fees/late-penalty';
import { ReportingService } from '../reporting.service';
import { DashboardFixture, FIXTURE_SECRETS } from './dashboard-fixture.testing';
import { dashboardStatsParts, dashboardStatsService } from './dashboard-stats-service.testing';

/**
 * The dashboard's old debts and treasury against a real Postgres (docs/dashboard-statistics.md,
 * batch 2): the figures worked out by hand, and the same ones the old-debts report and the
 * treasury page give for the same rows.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

const SCHEMA = 'tenant_dashboard_money_spec';

type ActiveTreasury = Extract<DashboardTreasuryStats, { active: true }>;

describeIfDb('the dashboard’s old debts and treasury', () => {
  jest.setTimeout(180_000);

  const today = municipalToday();
  const context = new TenantContextService();
  let client: Client;
  let fixture: DashboardFixture;
  let prisma: ReturnType<typeof tenantTestClient>;
  let staffId: string;
  let citizenId: string;
  let safe: string;

  const within = <T>(work: () => Promise<T>) =>
    context.run({ tenantId: 't', tenantSlug: 't', schemaName: SCHEMA, prisma }, work);
  const manager = async () => {
    const reporting = new ReportingService(
      context,
      new EventEmitter2(),
      { get: async () => null, set: async () => undefined } as never,
      new ConfigService({ DASHBOARD_CACHE_TTL_SECONDS: 60 }),
      dashboardStatsService(context, new EventEmitter2()),
    );
    return (await within(() => reporting.getAnalytics())).manager;
  };
  const activeTreasury = async (): Promise<ActiveTreasury> => {
    const { treasury } = await manager();
    if (!treasury.active) throw new Error('the treasury is live in this fixture');
    return treasury;
  };
  const month = (back: number) => fixture.monthStart(back).slice(0, 7);

  /** Beside the fixture's 700 of 2020: a second fee of that year, another year, and what the report leaves out. */
  async function seedArrears() {
    const approved = await fixture.approvedArrearsBatch(staffId);
    const draft = await fixture.put('arrears_batches', { preparedById: staffId });
    const line = (amount: number, row: Record<string, unknown>) => fixture.arrearsLine(approved, 2020, amount, { feeType: 'RENTAL_VALUE', ...row });
    const billed = async (amount: number, row: Record<string, unknown>, lineRow: Record<string, unknown> = {}) =>
      fixture.put('citizen_payments', {
        citizenId,
        title: 'متأخرات',
        amount,
        dueDate: '2020-12-31',
        arrearsLineId: await line(amount, lineRow),
        ...row,
      });
    await billed(0.1, { paidAmount: 0.1, paymentStatus: 'PAID' });
    await billed(0.2, { paidAmount: 0.2, paymentStatus: 'PAID' }, { feeType: 'LICENSE' });
    await billed(300, { paymentStatus: 'CANCELLED', cancelledAt: '2026-01-01', cancelledById: staffId, cancellationReason: 'x' });
    await billed(200, {
      paidAmount: 50,
      paymentStatus: 'WRITTEN_OFF',
      writtenOffAt: '2026-01-05',
      writtenOffById: staffId,
      writeOffAmount: 150,
      writeOffReason: 'x',
      writeOffDecisionRef: '1',
      writeOffDecisionDate: '2026-01-04',
    });
    // No bill yet, in a year of its own.
    await line(90, { year: 2019 });
    // Dropped, discarded, and a batch nobody approved.
    await line(5000, { decision: 'DROP', dropReason: 'x' });
    await line(5000, { discardedAt: '2026-01-01' });
    await fixture.arrearsLine(draft, 2018, 5000);
  }

  async function seedTreasury() {
    const safeUsd = await fixture.seededWallet('CASH_SAFE', 'USD');
    const whish = await fixture.seededWallet('WHISH_ACCOUNT', 'LBP');
    const lastDayBefore = (back: number) => addDaysToDay(fixture.monthStart(back), -1);

    // A bill in ليرة paid with a $20 note, two months back: dollars in, the change out.
    const noteDay = `${fixture.monthStart(2)}T10:00:00Z`;
    await fixture.treasuryEntry(safeUsd, 20, 'CITIZEN_PAYMENT', noteDay, { currency: 'USD' });
    await fixture.treasuryEntry(safe, -1690, 'CITIZEN_PAYMENT', noteDay);
    // 22:30 UTC on that month's last day is already the next month in Beirut.
    const voucher = await fixture.treasuryEntry(whish, 500, 'INCOME_VOUCHER', `${lastDayBefore(1)}T22:30:00Z`);
    const expense = await fixture.treasuryEntry(whish, -40.1, 'EXPENSE_VOUCHER', `${fixture.monthStart(1)}T10:00:00Z`);
    await fixture.treasuryEntry(whish, -0.2, 'EXPENSE_VOUCHER', `${fixture.monthStart(1)}T10:00:00Z`);
    // Both cancelled today: last month keeps them, this month is lowered.
    await fixture.treasuryEntry(whish, -500, 'INCOME_VOUCHER', `${today}T08:00:00Z`, { reversalOfId: voucher });
    await fixture.treasuryEntry(whish, 40.1, 'EXPENSE_VOUCHER', `${today}T08:00:00Z`, { reversalOfId: expense });

    const count = (accountId: string, businessDate: string, currency: string, expected: number, counted: number) =>
      fixture.put('treasury_counts', {
        accountId,
        currency,
        businessDate,
        expectedAmount: expected,
        countedAmount: counted,
        difference: counted - expected,
        varianceReason: FIXTURE_SECRETS.countReason,
        countedById: staffId,
      });
    await count(safeUsd, today, 'USD', 20, 25);
    // An earlier day's count is not the last one.
    await count(whish, addDaysToDay(today, -1), 'LBP', 1, 1);

    await fixture.put('expense_requests', {
      categoryId: staffId,
      accountId: safe,
      currency: 'LBP',
      amount: 10,
      payee: FIXTURE_SECRETS.payee,
      description: 'x',
      requestedById: staffId,
      decision: 'REJECTED',
      decisionReason: 'x',
      decidedAt: '2026-01-01',
      decidedById: staffId,
    });
    // A second collector's custody: the two are one total.
    const custody = await fixture.put('treasury_accounts', { name: FIXTURE_SECRETS.walletName, type: 'COLLECTOR_CUSTODY', currency: 'LBP', ownerId: citizenId });
    await fixture.treasuryEntry(custody, 25, 'TRANSFER', `${today}T08:00:00Z`);
    await fixture.treasuryEntry(safe, -25, 'TRANSFER', `${today}T08:00:00Z`);
  }

  beforeAll(async () => {
    client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    fixture = new DashboardFixture(client, SCHEMA, today);
    await fixture.migrate();
    await fixture.seed();
    const { rows } = await client.query<{ id: string }>(`SELECT id FROM users WHERE kind = 'STAFF'`);
    staffId = rows[0]!.id;
    citizenId = (await client.query<{ id: string }>(`SELECT id FROM users WHERE kind = 'CITIZEN'`)).rows[0]!.id;
    safe = await fixture.seededWallet('CASH_SAFE', 'LBP');
    await client.query('SET session_replication_role = replica');
    await seedArrears();
    await seedTreasury();
    await client.query('SET session_replication_role = DEFAULT');
    prisma = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await fixture?.drop();
    await client?.end();
  });

  it('old debts: one row per year over every fee type, without a draft, dropped or discarded line', async () => {
    expect((await manager()).arrears).toEqual({
      byYear: [
        { year: 2019, billed: 0, collected: 0, cancelled: 0, writtenOff: 0, owed: 0, waiting: 90 },
        // 700, 0.10, 0.20, 300 and 200, to the cent.
        { year: 2020, billed: 1200.3, collected: 150.3, cancelled: 300, writtenOff: 150, owed: 600, waiting: 0 },
      ],
    });
  });

  it('old debts: the years add up to the report’s own totals', async () => {
    const { byYear } = (await manager()).arrears;
    const [, , report] = dashboardStatsParts(context, new EventEmitter2());
    const { totals } = await within(() => report.report());
    for (const figure of ['billed', 'collected', 'cancelled', 'writtenOff', 'owed', 'waiting'] as const) {
      expect(byYear.reduce((sum, row) => sum + row[figure], 0)).toBeCloseTo(totals[figure], 2);
    }
  });

  it('treasury: the wallets, the custody and the waiting requests are the treasury page’s', async () => {
    const stats = await activeTreasury();
    const [, , , treasury] = dashboardStatsParts(context, new EventEmitter2());
    const overview = await within(() => treasury.overview());

    expect(stats.wallets).toEqual(overview.accounts.map(({ name, type, currency, balance }) => ({ name, type, currency, balance })));
    expect(stats.heldByCollectors).toEqual(overview.heldByCollectors);
    expect(stats.pendingExpenseRequests).toBe(overview.pendingExpenseRequests);

    expect(stats.wallets.map(({ type, currency, balance }) => [type, currency, balance])).toEqual([
      ['CASH_SAFE', 'LBP', 985_859],
      ['CASH_SAFE', 'USD', 20],
      ['WHISH_ACCOUNT', 'LBP', -0.2],
      ['WHISH_ACCOUNT', 'USD', 0],
    ]);
    expect(stats.heldByCollectors).toEqual([{ currency: 'LBP', amount: 75 }]);
    expect(stats.pendingExpenseRequests).toBe(1);
  });

  it('treasury: six months per currency, empty before the go-live, with reversals in the month they were made', async () => {
    const unknown = [5, 4, 3].map((back) => ({ month: month(back), income: null, expenses: null }));
    expect((await activeTreasury()).byMonth).toEqual([
      {
        currency: 'LBP',
        months: [
          ...unknown,
          { month: month(2), income: -1690, expenses: 0 },
          { month: month(1), income: 500, expenses: 40.3 },
          // 200 and 70 less the 500 cancelled; 300 less the 40.10. No transfer, no opening balance.
          { month: month(0), income: -230, expenses: 259.9 },
        ],
      },
      {
        currency: 'USD',
        months: [
          ...unknown,
          { month: month(2), income: 20, expenses: 0 },
          { month: month(1), income: 0, expenses: 0 },
          { month: month(0), income: 0, expenses: 0 },
        ],
      },
    ]);
  });

  it('treasury: the last count is every wallet of the latest counted day, with its signed difference', async () => {
    const { lastCount } = await activeTreasury();
    expect(lastCount).toEqual({
      date: today,
      wallets: [
        { name: expect.any(String), type: 'CASH_SAFE', currency: 'LBP', expected: 987_574, counted: 987_500, difference: -74 },
        { name: expect.any(String), type: 'CASH_SAFE', currency: 'USD', expected: 20, counted: 25, difference: 5 },
      ],
    });
  });

  it('names no one: no collector, owner, counter, payee or reason', async () => {
    const { arrears, treasury } = await manager();
    const answer = JSON.stringify({ arrears, treasury });
    for (const secret of [...Object.values(FIXTURE_SECRETS), staffId, safe]) expect(answer).not.toContain(secret);
  });

  it('says a treasury that never went live is not active, and nothing more', async () => {
    await client.query('UPDATE system_settings SET "treasuryGoLiveAt" = NULL');
    expect((await manager()).treasury).toEqual({ active: false });
  });
});
