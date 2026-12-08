import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { municipalToday, type RecordViolationFineInput } from '@mechanization/shared-schemas';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { PrismaAuditRepository } from '../../../infrastructure/repositories/audit.repository';
import { APP_CONFIG } from '../../common/app.config';
import { StaffActor } from '../../common/actor';
import { AuditService } from '../audit/audit.service';
import { TreasuryLedgerService } from '../treasury/treasury-ledger.service';
import { feeServices } from './fee-services.testing';
import { ParcelDuesService } from './parcel-dues.service';
import { PaymentLedgerService } from './payment-ledger.service';
import { ViolationFinesService } from './violation-fines.service';
import { ViolationTypesService } from './violation-types.service';
import type { BillLifecycleService } from './bill-lifecycle.service';
import type { FeesService } from './fees.service';

/**
 * «غرامة مخالفة» against a real Postgres (BF-41; docs/billing-charges-plan.md §7): record → approve → pay → receipt, a
 * cancel before and after approval, an approval twice, a retry after a lost answer, a recorder who approves (the switch), a
 * fine tied to a parcel blocking its clearance, an archived file, and the audit row of every act.
 *
 * The town, synthetic: «هنا» holds a shop on parcel 100; her neighbour holds a flat on 200; a third file is archived.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_violation_fines_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('violation fines (BF-41)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let fees: FeesService;
  let billLifecycle: BillLifecycleService;
  let types: ViolationTypesService;
  let fines: ViolationFinesService;
  let parcelDues: ParcelDuesService;
  let typeId = '';
  let shopId = '';
  let neighbourUnitId = '';

  const ids = { accountant: randomUUID(), manager: randomUUID(), second: randomUUID() };
  const ACCOUNTANT: StaffActor = { id: ids.accountant, role: 'ACCOUNTANT' };
  const MANAGER: StaffActor = { id: ids.manager, role: 'SUPER_ADMIN' };
  const SECOND_MANAGER: StaffActor = { id: ids.second, role: 'SUPER_ADMIN' };
  const person = { hana: randomUUID(), neighbour: randomUUID(), archived: randomUUID() };

  const scoped = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'spec', tenantSlug: 'fines', schemaName: SCHEMA, prisma: db }, work);

  const today = municipalToday();
  const input = (over: Partial<RecordViolationFineInput> = {}): RecordViolationFineInput => ({
    citizenId: person.hana,
    violationTypeId: typeId,
    amount: 750_000,
    referenceNumber: `محضر ${randomUUID().slice(0, 6)}`,
    violationDate: today,
    clientRequestId: randomUUID(),
    ...over,
  });
  const record = (over: Partial<RecordViolationFineInput> = {}, actor = ACCOUNTANT) =>
    scoped(() => fines.record(input(over), actor));
  const approve = (id: string, actor = MANAGER) => scoped(() => fines.approve(id, actor));
  const cancel = (id: string, reason = 'قرار المحكمة بإبطال المحضر', actor = MANAGER) =>
    scoped(() => fines.cancel(id, { reason }, actor));
  const cash = (paymentId: string, amount: number) =>
    scoped(() => fees.settleInPerson({ paymentId, method: 'CASH', amount, clientRequestId: randomUUID(), actor: MANAGER }));
  const audited = (action: string, entityId: string) => db.auditLogEntry.count({ where: { action, entityId } });

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    const audit = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    const payments = new PaymentLedgerService(context, audit, new TreasuryLedgerService(context));
    const cache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      invalidatePrefix: jest.fn().mockResolvedValue(undefined),
    } as never;
    const events = new EventEmitter2();
    ({ fees, billLifecycle } = feeServices(context, events, {} as never, cache, payments, audit));
    types = new ViolationTypesService(context, audit);
    fines = new ViolationFinesService(context, audit, fees, billLifecycle, events);
    parcelDues = new ParcelDuesService(context);

    const staff = (id: string, role: string) => ({
      id, kind: 'STAFF' as const, tenantSlug: 'fines', email: `${id}@fines.gov.lb`, firstName: role, lastName: 'البلدية', role: role as never,
    });
    await db.user.createMany({
      data: [
        staff(ids.accountant, 'ACCOUNTANT'),
        staff(ids.manager, 'SUPER_ADMIN'),
        staff(ids.second, 'SUPER_ADMIN'),
        ...Object.entries(person).map(([key, id]) => ({
          id, kind: 'CITIZEN' as const, tenantSlug: 'fines', firstName: key, middleName: 'محمد', lastName: 'حداد',
          referenceNumber: `REF-${id.slice(0, 8)}`, phone: '+96170123456', isActive: key !== 'archived',
        })),
      ],
    });

    // Parcel 100 holds her shop, parcel 200 her neighbour's flat.
    const holder = async (parcel: string, citizenId: string, unitType: string) => {
      const building = await db.building.create({
        data: { parcelNumber: parcel, codeSuffix: 'A', code: `A1-${parcel}-A`, structureType: 'MIXED_USE' as never, floorsCount: 1, createdById: ids.manager },
      });
      const unit = await db.unit.create({
        data: { buildingId: building.id, unitCode: '0001', floor: 0, sequence: 1, unitType: unitType as never, unitArea: 50, unitStatus: 'OWNER_OCCUPIED' as never, surveyStatus: 'COMPLETE' as never },
      });
      const registration = await db.registration.create({ data: { citizenId, referenceNumber: `F-${randomUUID()}`, createdById: ids.manager } });
      const entry = await db.propertyEntry.create({
        data: { registrationId: registration.id, occupancyType: 'OWNER' as never, propertyType: 'BUILDING' as never, propertyNumber: parcel, buildingId: building.id },
      });
      await db.buildingUnit.create({
        data: { propertyEntryId: entry.id, unitId: unit.id, unitType: unitType as never, unitArea: 50, unitStatus: 'OWNER_OCCUPIED' as never },
      });
      await db.unitOccupancy.create({ data: { unitId: unit.id, citizenId, role: 'OWNER' as never, registrationId: registration.id } });
      return unit.id;
    };
    shopId = await holder('100', person.hana, 'SHOP');
    neighbourUnitId = await holder('200', person.neighbour, 'APARTMENT');

    typeId = (await scoped(() => types.create({ nameAr: 'مخالفة بناء', defaultAmount: 750_000, revenueArticle: '12/3' }, MANAGER))).id;
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  describe('the types', () => {
    it('lists the active types by their order, switches one off without deleting it, and refuses a taken name', async () => {
      const second = await scoped(() => types.create({ nameAr: 'إشغال الرصيف' }, MANAGER));
      expect((await scoped(() => types.list({ includeInactive: false }))).map((type) => type.nameAr)).toEqual(
        expect.arrayContaining(['مخالفة بناء', 'إشغال الرصيف']),
      );
      await scoped(() => types.update(second.id, { isActive: false }, MANAGER));
      expect((await scoped(() => types.list({ includeInactive: false }))).map((type) => type.id)).not.toContain(second.id);
      expect((await scoped(() => types.list({ includeInactive: true }))).map((type) => type.id)).toContain(second.id);
      await expect(scoped(() => types.create({ nameAr: 'إشغال الرصيف' }, MANAGER))).rejects.toMatchObject({ code: 'VIOLATION_TYPE_NAME_TAKEN' });
      await expect(scoped(() => types.update(randomUUID(), { isActive: true }, MANAGER))).rejects.toMatchObject({ code: 'VIOLATION_TYPE_NOT_FOUND' });
      expect(await audited('VIOLATION_TYPE_UPDATED', second.id)).toBe(1);
    });

    it('records no fine under a type switched off', async () => {
      const off = await scoped(() => types.create({ nameAr: `نوع مطفأ ${randomUUID().slice(0, 4)}` }, MANAGER));
      await scoped(() => types.update(off.id, { isActive: false }, MANAGER));
      await expect(record({ violationTypeId: off.id })).rejects.toMatchObject({ code: 'VIOLATION_TYPE_INACTIVE' });
      await expect(record({ violationTypeId: randomUUID() })).rejects.toMatchObject({ code: 'VIOLATION_TYPE_NOT_FOUND' });
    });
  });

  describe('record → approve → pay → receipt', () => {
    it('owes nothing until it is approved: no bill, no charge, no number', async () => {
      const fine = await record();
      expect(fine).toMatchObject({ status: 'PENDING_APPROVAL', number: null, billId: null, paidAmount: null });
      expect(await db.citizenPayment.count({ where: { citizenId: person.hana, title: { contains: fine.referenceNumber } } })).toBe(0);
      expect(await db.feeCharge.count({ where: { violationFineId: fine.id } })).toBe(0);
      expect(await audited('VIOLATION_FINE_RECORDED', fine.id)).toBe(1);
    });

    it('raises one bill and one FINE charge on approval, under its own «FIN-» number, due the day it is approved', async () => {
      const recorded = await record();
      const fine = await approve(recorded.id);
      expect(fine).toMatchObject({ status: 'APPROVED', approvedByName: expect.any(String) });
      expect(fine.number).toMatch(/^FIN-\d{4}-\d{4}$/);

      const bill = await db.citizenPayment.findUniqueOrThrow({ where: { id: fine.billId! } });
      expect(bill).toMatchObject({ citizenId: person.hana, invoiceNumber: fine.number, periodKey: 'ONCE', paymentStatus: 'UNPAID' });
      expect(Number(bill.amount)).toBe(750_000);
      expect(bill.dueDate.toISOString().slice(0, 10)).toBe(today);
      expect(bill.title).toContain(recorded.referenceNumber);

      const charge = await db.feeCharge.findUniqueOrThrow({ where: { violationFineId: fine.id } });
      expect(charge).toMatchObject({ kind: 'FINE', liableCitizenId: person.hana, billId: bill.id, status: 'OPEN', feeTypeId: null, feeNoticeId: null });
      expect(await audited('VIOLATION_FINE_APPROVED', fine.id)).toBe(1);
    });

    it('reaches every read of a bill as «غرامة مخالفة», with its type and reference', async () => {
      const fine = await approve((await record({ referenceNumber: 'محضر ضبط 4411' })).id);
      const staffBill = await scoped(() => fees.getPaymentById(fine.billId!));
      expect(staffBill.fine).toMatchObject({ number: fine.number, typeNameAr: 'مخالفة بناء', referenceNumber: 'محضر ضبط 4411', propertyNumber: null });
      const portal = await scoped(() => fees.listForCitizen(person.hana));
      expect(portal.find((bill) => bill.id === fine.billId)?.fine).toMatchObject({ referenceNumber: 'محضر ضبط 4411' });
    });

    it('is paid at the counter like any bill, and a receipt is taken for it', async () => {
      const fine = await approve((await record()).id);
      const paid = await cash(fine.billId!, 750_000);
      expect(paid).toBeTruthy();
      const bill = await db.citizenPayment.findUniqueOrThrow({ where: { id: fine.billId! } });
      expect(bill.paymentStatus).toBe('PAID');
      expect(Number(bill.paidAmount)).toBe(750_000);
      expect((await scoped(() => fines.get(fine.id))).paidAmount).toBe(750_000);
      expect(await db.paymentTransaction.count({ where: { paymentId: fine.billId! } })).toBeGreaterThan(0);
    });

    it('is refused a second approval, and two approvals racing make one bill', async () => {
      const recorded = await record();
      await approve(recorded.id);
      await expect(approve(recorded.id)).rejects.toMatchObject({ code: 'VIOLATION_FINE_NOT_PENDING', params: { status: 'APPROVED' } });

      const raced = await record();
      const outcomes = await Promise.allSettled([approve(raced.id), approve(raced.id, SECOND_MANAGER)]);
      expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
      expect(await db.feeCharge.count({ where: { violationFineId: raced.id } })).toBe(1);
      expect(await db.citizenPayment.count({ where: { violationFine: { is: { id: raced.id } } } })).toBe(1);
    });

    it('lets the one who recorded it approve it, until the switch makes maker and checker two people', async () => {
      const own = await record({}, MANAGER);
      expect(await approve(own.id, MANAGER)).toMatchObject({ status: 'APPROVED' });

      const config = APP_CONFIG.violationFines as { approverMustDifferFromRecorder: boolean };
      config.approverMustDifferFromRecorder = true;
      try {
        const mine = await record({}, MANAGER);
        await expect(approve(mine.id, MANAGER)).rejects.toMatchObject({ code: 'VIOLATION_FINE_SELF_APPROVAL' });
        expect(await approve(mine.id, SECOND_MANAGER)).toMatchObject({ status: 'APPROVED' });
      } finally {
        config.approverMustDifferFromRecorder = false;
      }
    });
  });

  describe('a retry after a lost answer', () => {
    it('is answered with the first fine, and one key never records another', async () => {
      const first = input();
      const a = await scoped(() => fines.record(first, ACCOUNTANT));
      const again = await scoped(() => fines.record(first, ACCOUNTANT));
      expect(again).toMatchObject({ id: a.id, replayed: true });
      await expect(scoped(() => fines.record({ ...first, amount: 1_000_000 }, ACCOUNTANT))).rejects.toMatchObject({
        code: 'VIOLATION_FINE_REQUEST_REUSED',
        details: { fineId: a.id },
      });
      expect(await db.violationFine.count({ where: { clientRequestId: first.clientRequestId } })).toBe(1);
    });

    it('makes one fine of two presses that meet', async () => {
      const first = input();
      const [x, y] = await Promise.all([scoped(() => fines.record(first, ACCOUNTANT)), scoped(() => fines.record(first, ACCOUNTANT))]);
      expect(x.id).toBe(y.id);
      expect(await db.violationFine.count({ where: { clientRequestId: first.clientRequestId } })).toBe(1);
    });
  });

  describe('cancelling', () => {
    it('cancels a fine waiting for approval with its reason, and it never owed anything', async () => {
      const fine = await cancel((await record()).id);
      expect(fine).toMatchObject({ status: 'CANCELLED', cancellationReason: 'قرار المحكمة بإبطال المحضر', billId: null });
      await expect(cancel(fine.id)).rejects.toMatchObject({ code: 'VIOLATION_FINE_ALREADY_CANCELLED' });
      await expect(approve(fine.id)).rejects.toMatchObject({ code: 'VIOLATION_FINE_NOT_PENDING', params: { status: 'CANCELLED' } });
      expect(await audited('VIOLATION_FINE_CANCELLED', fine.id)).toBe(1);
    });

    it('cancels an approved, unpaid fine with its bill and its charge, and the record stays', async () => {
      const approved = await approve((await record()).id);
      const cancelled = await cancel(approved.id);
      expect(cancelled).toMatchObject({ status: 'CANCELLED', number: approved.number, billId: approved.billId });
      expect((await db.citizenPayment.findUniqueOrThrow({ where: { id: approved.billId! } })).paymentStatus).toBe('CANCELLED');
      expect((await db.feeCharge.findUniqueOrThrow({ where: { violationFineId: approved.id } })).status).toBe('CANCELLED');
      expect(await db.violationFine.count({ where: { id: approved.id } })).toBe(1);
    });

    it('refuses to cancel a fine with money on its bill: the receipt is reversed first', async () => {
      const approved = await approve((await record()).id);
      await cash(approved.billId!, 750_000);
      await expect(cancel(approved.id)).rejects.toMatchObject({ code: 'BILL_CANCEL_HAS_PAYMENTS' });
      // Nothing moved: the fine is still approved, its bill still paid.
      expect(await scoped(() => fines.get(approved.id))).toMatchObject({ status: 'APPROVED', paidAmount: 750_000 });

      const transaction = await db.paymentTransaction.findFirstOrThrow({ where: { paymentId: approved.billId!, reversalOfId: null }, select: { id: true } });
      await scoped(() => billLifecycle.reverseTransaction({ transactionId: transaction.id, note: 'استُرد المبلغ بقرار المحكمة', actor: MANAGER }));
      expect(await cancel(approved.id)).toMatchObject({ status: 'CANCELLED' });
    });
  });

  describe('tied to a property', () => {
    it('is tied to one of her units, carries its parcel on the bill, and blocks the parcel’s clearance while unpaid', async () => {
      const fine = await record({ unitId: shopId, referenceNumber: 'محضر 100' });
      expect(fine.property).toMatchObject({ unitId: shopId, unitCode: '0001', propertyNumber: '100' });
      const approved = await approve(fine.id);

      // «المستحق على عقار» lists it on the parcel, with the unit, and the fines tied to nothing apart.
      const dues = await scoped(() => parcelDues.dues('100'));
      expect(dues.bills.find((bill) => bill.paymentId === approved.billId)).toMatchObject({ onParcel: 750_000, unitCodes: ['0001'] });
      expect(dues.unlinked.map((bill) => bill.paymentId)).not.toContain(approved.billId);
      // Paid, it blocks nothing: the clearance is open again.
      await cash(approved.billId!, 750_000);
      const after = await scoped(() => parcelDues.dues('100'));
      expect([...after.bills, ...after.unlinked].map((bill) => bill.paymentId)).not.toContain(approved.billId);

      const charge = await db.feeCharge.findUniqueOrThrow({ where: { violationFineId: approved.id } });
      expect(charge).toMatchObject({ unitKey: `unit:${shopId}`, unitId: shopId });
    });

    it('is tied to a رقم العقار she holds, typed in Arabic digits, and to nobody else’s', async () => {
      const fine = await record({ propertyNumber: '١٠٠' });
      expect(fine.property).toMatchObject({ unitId: null, propertyNumber: '100' });
      await expect(record({ propertyNumber: '200' })).rejects.toMatchObject({ code: 'VIOLATION_FINE_PROPERTY_NOT_HELD' });
    });

    it('refuses a unit that is her neighbour’s, and writes nothing', async () => {
      const before = await db.violationFine.count();
      await expect(record({ unitId: neighbourUnitId })).rejects.toMatchObject({ code: 'VIOLATION_FINE_PROPERTY_NOT_HELD' });
      expect(await db.violationFine.count()).toBe(before);
    });
  });

  describe('whose fine it is', () => {
    it('refuses a fine on an archived file, as a fee is', async () => {
      await expect(record({ citizenId: person.archived })).rejects.toMatchObject({ code: 'FEE_CITIZEN_ARCHIVED' });
      await expect(record({ citizenId: randomUUID() })).rejects.toMatchObject({ code: 'CITIZEN_NOT_FOUND' });
    });

    it('refuses to approve a fine whose file was archived since it was recorded', async () => {
      const mine = randomUUID();
      await db.user.create({
        data: { id: mine, kind: 'CITIZEN', tenantSlug: 'fines', firstName: 'مؤقت', lastName: 'حداد', referenceNumber: `REF-${mine.slice(0, 8)}`, phone: '+96170123456' },
      });
      const fine = await record({ citizenId: mine });
      await db.user.update({ where: { id: mine }, data: { isActive: false } });
      await expect(approve(fine.id)).rejects.toMatchObject({ code: 'FEE_CITIZEN_ARCHIVED' });
    });
  });

  describe('reported apart from fees (D11)', () => {
    it('lists the register and the queue by status, and sums what is waiting, approved, brought in and cancelled', async () => {
      const queue = await scoped(() => fines.list({ status: 'PENDING_APPROVAL', limit: 100, offset: 0 }));
      expect(queue.items.every((fine) => fine.status === 'PENDING_APPROVAL')).toBe(true);
      expect(queue.total).toBe(queue.items.length);

      const person_ = await scoped(() => fines.list({ citizenId: person.hana, limit: 100, offset: 0 }));
      expect(person_.items.every((fine) => fine.citizen.id === person.hana)).toBe(true);
      const found = await scoped(() => fines.list({ search: 'محضر ضبط 4411', limit: 10, offset: 0 }));
      expect(found.total).toBe(1);

      const summary = await scoped(() => fines.summary());
      expect(summary.approved.count).toBeGreaterThan(0);
      expect(summary.pending.count).toBe(queue.total);
      expect(summary.approved.collected).toBeGreaterThanOrEqual(750_000);
      expect(summary.cancelled.count).toBeGreaterThan(0);
      // Brought in plus owed never exceeds what the approved fines came to.
      expect(summary.approved.collected + summary.approved.owed).toBeLessThanOrEqual(summary.approved.amount);
    });
  });
});
