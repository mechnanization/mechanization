import { TenantContextService, type TenantScope } from '../../../infrastructure/context/tenant-context.service';
import { inTenantScope } from '../../../infrastructure/context/in-tenant-scope.testing';
import { BuildingsService } from './buildings.service';
import { OccupancyWritesService } from './occupancy-writes.service';
import { UnitVisitsService } from './unit-visits.service';
import { UnitsService } from './units.service';

/*
  `settleUnit` (the one status rule) reads a dozen tables these fakes do not
  model. Its behaviour is pinned by `unit-status.spec.ts` and the DB suites;
  here it is a collaborator, and what these tests check is that it is asked.
*/
jest.mock('./unit-status', () => ({
  ...jest.requireActual('./unit-status'),
  settleUnit: jest.fn().mockResolvedValue(null),
}));

/**
 * «إنهاء الإشغال» and «تأكيد الشغور», after the first week in the field.
 *
 * Inspectors pressed «إنهاء الإشغال» by mistake — and on purpose, because
 * «تأكيد الشغور» refused any unit with an owner on it and told them to end the
 * owner first, which erased the ownership. These pin the three rules that
 * replaced that: a reason is stored, an ended spell is not ended twice, and an
 * owner does not stand in the way of recording a vacancy — though a seasonal
 * home does, because its owners being away is what the state means.
 */

const actor = { id: 'staff-1', role: 'FIELD_INSPECTOR' as const };

/*
  A real tenant scope over the mock, entered for every call (`inTenantScope`):
  the vacancy writes run in `runInTenantTransaction` since audit ARCH-03, and
  the mock's `$transaction` hands the work the same mock back as `tx`.
*/
function services(db: Record<string, unknown>) {
  const context = new TenantContextService();
  const scope: TenantScope = {
    tenantId: 'tenant-1',
    tenantSlug: 'albazourieh',
    schemaName: 'tenant_albazourieh',
    prisma: db as unknown as TenantScope['prisma'],
  };
  const cases = {
    resolveForUnit: jest.fn().mockResolvedValue(0),
    resolveVacancyCasesForUnit: jest.fn().mockResolvedValue(0),
  } as never;
  const events = { emit: jest.fn() } as never;
  const buildings = new BuildingsService(context, events);
  const unitVisits = new UnitVisitsService(context, cases, events, buildings);
  return {
    units: inTenantScope(new UnitsService(context, events, buildings), context, scope),
    unitVisits: inTenantScope(unitVisits, context, scope),
    occupancyWrites: inTenantScope(new OccupancyWritesService(context, cases, events, buildings, unitVisits), context, scope),
  };
}

/** «تأكيد الشغور» and its undo: `UnitVisitsService` since audit GOD-06. */
function visits(db: Record<string, unknown>) {
  return services(db).unitVisits;
}

/** The unit edit: `UnitsService` since audit GOD-07. */
function units(db: Record<string, unknown>) {
  return services(db).units;
}

/** «إنهاء الإشغال»: `OccupancyWritesService` since audit GOD-05. */
function occupancy(db: Record<string, unknown>) {
  return services(db).occupancyWrites;
}

function occupancyDb(existing: Record<string, unknown>) {
  const update = jest.fn().mockResolvedValue({
    id: 'occ-1',
    unitId: 'unit-1',
    citizenId: 'citizen-1',
    role: 'OWNER',
    shares: null,
    fromDate: new Date('2026-01-01'),
    toDate: new Date('2026-09-12'),
    endReason: 'OWNERSHIP_TRANSFERRED',
    registrationId: null,
    citizen: { firstName: 'يوسف', lastName: 'جفال' },
  });
  return {
    update,
    db: {
      unitOccupancy: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'occ-1',
          unitId: 'unit-1',
          citizenId: 'citizen-1',
          role: 'OWNER',
          fromDate: new Date('2026-01-01'),
          toDate: null,
          unit: { buildingId: 'building-1', unitCode: '0102' },
          ...existing,
        }),
        update,
      },
      buildingUnit: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      propertyEntry: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      unit: { count: jest.fn().mockResolvedValue(4) },
    },
  };
}

describe('endOccupancy', () => {
  it('stores why the spell ended', async () => {
    const { db, update } = occupancyDb({});

    const row = await occupancy(db).endOccupancy('occ-1', { reason: 'OWNERSHIP_TRANSFERRED' }, actor);

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ endReason: 'OWNERSHIP_TRANSFERRED' }),
      }),
    );
    expect(row.endReason).toBe('OWNERSHIP_TRANSFERRED');
  });

  it('refuses a spell that has already ended instead of re-dating it', async () => {
    const { db, update } = occupancyDb({ toDate: new Date('2026-09-12') });

    await expect(
      occupancy(db).endOccupancy('occ-1', { reason: 'MOVED_OUT' }, actor),
    ).rejects.toThrow(expect.objectContaining({ code: 'OCCUPANCY_ALREADY_ENDED' }));
    expect(update).not.toHaveBeenCalled();
  });

  it('refuses a reason that does not fit the capacity — an owner does not «move out»', async () => {
    const { db, update } = occupancyDb({});

    await expect(
      occupancy(db).endOccupancy('occ-1', { reason: 'MOVED_OUT' }, actor),
    ).rejects.toThrow(expect.objectContaining({ code: 'OWNERSHIP_END_REASON_INVALID' }));
    expect(update).not.toHaveBeenCalled();
  });

  it('accepts «سُجِّل بالخطأ» for any capacity', async () => {
    const { db, update } = occupancyDb({ role: 'TENANT' });

    await occupancy(db).endOccupancy('occ-1', { reason: 'RECORDED_IN_ERROR' }, actor);
    expect(update).toHaveBeenCalled();
  });

  it('refuses an end date before the spell began', async () => {
    const { db, update } = occupancyDb({});

    await expect(
      occupancy(db).endOccupancy(
        'occ-1',
        { reason: 'OWNERSHIP_TRANSFERRED', toDate: new Date('2025-06-01') },
        actor,
      ),
    ).rejects.toThrow(expect.objectContaining({ code: 'OCCUPANCY_END_BEFORE_START' }));
    expect(update).not.toHaveBeenCalled();
  });
});

describe('confirmVacancy / updateUnit — calling a unit empty', () => {
  function unitDb(
    liveNonOwners: number,
    state: {
      unitStatus?: string | null;
      ownerCardStatus?: string | null;
      /** A confirmation already standing on the unit. */
      standing?: { id: string; observedAt: Date } | null;
    } = {},
  ) {
    const count = jest.fn().mockResolvedValue(liveNonOwners);
    const createVacancy = jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({
        id: 'vac-1',
        unitId: 'unit-1',
        basis: data.basis ?? null,
        observedAt: (data.observedAt as Date) ?? new Date('2026-09-13'),
        notes: data.notes ?? null,
        confirmedById: data.confirmedById ?? null,
        confirmedBy: null,
        previousUnitStatus: data.previousUnitStatus ?? null,
        previousSurveyStatus: data.previousSurveyStatus ?? null,
        endedAt: null,
        endReason: null,
        endNotes: null,
        endedById: null,
        endedBy: null,
        createdAt: new Date(),
      }),
    );
    const update = jest.fn().mockResolvedValue({
      id: 'unit-1',
      buildingId: 'building-1',
      floor: 1,
      sequence: 2,
      startCol: null,
      endCol: null,
      unitCode: '0102',
      postedNumber: null,
      unitType: 'APARTMENT',
      side: null,
      unitArea: null,
      unitStatus: 'VACANT',
      surveyStatus: 'VACANT_CONFIRMED',
      presenceMonths: [],
      ownerLastStayAt: null,
      vacancyDeclaredAt: null,
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const db: Record<string, unknown> = {
      // Every transaction in these paths is "the row and its effect", and the
      // mock runs the callback against the same delegates.
      $transaction: (run: (tx: unknown) => unknown) => run(db),
      unitVacancyConfirmation: {
        findFirst: jest.fn().mockResolvedValue(state.standing ?? null),
        create: createVacancy,
        update: jest.fn().mockResolvedValue({ id: 'vac-1' }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'vac-1',
          unitId: 'unit-1',
          basis: 'FIELD_INSPECTION',
          observedAt: new Date('2026-09-01'),
          notes: null,
          confirmedById: 'staff-1',
          confirmedBy: null,
          previousUnitStatus: null,
          previousSurveyStatus: null,
          endedAt: new Date('2026-09-13'),
          endReason: 'RECORDED_IN_ERROR',
          endNotes: null,
          endedById: 'staff-1',
          endedBy: null,
          createdAt: new Date(),
        }),
        count: jest.fn().mockResolvedValue(0),
      },
      unitVisit: { findFirst: jest.fn().mockResolvedValue(null) },
    };

    return {
      count,
      update,
      createVacancy,
      db: Object.assign(db, {
        unit: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'unit-1',
            buildingId: 'building-1',
            floor: 1,
            sequence: 2,
            unitCode: '0102',
            surveyStatus: 'COMPLETE',
            unitStatus: state.unitStatus ?? null,
          }),
          // A two-flat block, so the منزل-card inference never applies.
          findMany: jest.fn().mockResolvedValue([
            { id: 'unit-1', unitStatus: state.unitStatus ?? null },
            { id: 'unit-2', unitStatus: null },
          ]),
          update,
        },
        unitOccupancy: { count },
        buildingUnit: {
          findMany: jest
            .fn()
            .mockResolvedValue(
              state.ownerCardStatus ? [{ unitId: 'unit-1', unitStatus: state.ownerCardStatus }] : [],
            ),
        },
        propertyEntry: { findMany: jest.fn().mockResolvedValue([]) },
      }),
    };
  }

  it('counts only a tenant or a شاغل بتسامح as somebody living there — never the owner', async () => {
    const { db, count, update } = unitDb(0);

    await visits(db).confirmVacancy('unit-1', { basis: 'FIELD_INSPECTION' }, actor);

    expect(count).toHaveBeenCalledWith({
      where: { unitId: 'unit-1', toDate: null, role: { in: ['TENANT', 'FREE_OCCUPANT'] } },
    });
    expect(update).toHaveBeenCalled();
  });

  it('still refuses while a tenant is recorded in the unit', async () => {
    const { db, update } = unitDb(1);

    await expect(
      visits(db).confirmVacancy('unit-1', { basis: 'FIELD_INSPECTION' }, actor),
    ).rejects.toThrow(expect.objectContaining({ code: 'UNIT_VACANT_HAS_OCCUPANTS' }));
    expect(update).not.toHaveBeenCalled();
  });

  it('refuses a seasonal home — its owners being away is not a vacancy', async () => {
    const { db, update } = unitDb(0, { unitStatus: 'SEASONAL' });

    await expect(
      visits(db).confirmVacancy('unit-1', { basis: 'FIELD_INSPECTION' }, actor),
    ).rejects.toThrow(expect.objectContaining({ code: 'UNIT_SEASONAL_NOT_VACANT' }));
    expect(update).not.toHaveBeenCalled();
  });

  it('refuses where only the owner’s card says seasonal, because billing reads the card', async () => {
    const { db, update } = unitDb(0, { unitStatus: null, ownerCardStatus: 'SEASONAL' });

    await expect(
      visits(db).confirmVacancy('unit-1', { basis: 'OWNER_STATEMENT' }, actor),
    ).rejects.toThrow(expect.objectContaining({ code: 'UNIT_SEASONAL_NOT_VACANT' }));
    expect(update).not.toHaveBeenCalled();
  });

  it('still lets an owner-occupied card be overridden by a confirmed vacancy', async () => {
    const { db, update } = unitDb(0, { unitStatus: null, ownerCardStatus: 'OWNER_OCCUPIED' });

    await visits(db).confirmVacancy('unit-1', { basis: 'FIELD_INSPECTION' }, actor);
    expect(update).toHaveBeenCalled();
  });

  /*
    The snapshot is the whole of the undo. Without it, lifting a confirmation
    recorded in error could only guess what the flat said before — which is how
    a مؤجرة flat wrongly marked empty came back as «غير محدد» and was billed to
    its owner instead of its tenant.
  */
  it('stores what the unit said before, so the undo has something to restore', async () => {
    const { db, createVacancy } = unitDb(0, { unitStatus: 'RENTED' });

    await visits(db).confirmVacancy('unit-1', { basis: 'DECLARATION_FILED' }, actor);

    expect(createVacancy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          basis: 'DECLARATION_FILED',
          previousUnitStatus: 'RENTED',
          previousSurveyStatus: 'COMPLETE',
          confirmedById: 'staff-1',
        }),
      }),
    );
  });

  it('refuses a second confirmation on a unit that already has one standing', async () => {
    const { db, update } = unitDb(0, {
      standing: { id: 'vac-0', observedAt: new Date('2026-08-01') },
    });

    await expect(
      visits(db).confirmVacancy('unit-1', { basis: 'FIELD_INSPECTION' }, actor),
    ).rejects.toThrow(expect.objectContaining({ code: 'UNIT_VACANCY_ALREADY_CONFIRMED' }));
    expect(update).not.toHaveBeenCalled();
  });

  /*
    D-5 (the user's decision of 2026-12-10; FX-24): the rule follows the actor.
    An actor in VACANCY_CONFIRM_ROLES confirms; anyone else — the inspector —
    reports, and a confirming role's call on the report confirms it.
  */
  describe('a report or a confirmation: the actor decides (D-5)', () => {
    const row = (over: Record<string, unknown> = {}) => ({
      id: 'vac-1',
      unitId: 'unit-1',
      basis: 'FIELD_INSPECTION',
      observedAt: new Date(),
      notes: 'رأيتها فارغة',
      confirmedById: 'inspector-1',
      confirmedBy: null,
      awaitingConfirmation: true,
      approvedById: null,
      approvedBy: null,
      approvedAt: null,
      previousUnitStatus: null,
      previousSurveyStatus: 'COMPLETE',
      endedAt: null,
      endReason: null,
      endNotes: null,
      endedById: null,
      endedBy: null,
      createdAt: new Date(),
      ...over,
    });

    function withSpies(db: Record<string, unknown>) {
      const context = new TenantContextService();
      const scope: TenantScope = {
        tenantId: 'tenant-1',
        tenantSlug: 'albazourieh',
        schemaName: 'tenant_albazourieh',
        prisma: db as unknown as TenantScope['prisma'],
      };
      const cases = {
        resolveForUnit: jest.fn().mockResolvedValue(0),
        resolveVacancyCasesForUnit: jest.fn().mockResolvedValue(1),
      };
      const events = { emit: jest.fn() };
      const buildings = new BuildingsService(context, events as never);
      const unitVisits = inTenantScope(new UnitVisitsService(context, cases as never, events as never, buildings), context, scope);
      const actions = () =>
        events.emit.mock.calls.map(([, payload]) => (payload as { action?: string } | undefined)?.action).filter(Boolean);
      return { unitVisits, cases, actions };
    }

    it('writes a report when a field inspector calls the flat empty: no relief, no case closed', async () => {
      const { db, createVacancy, update } = unitDb(0);
      const { unitVisits, cases, actions } = withSpies(db);

      const result = await unitVisits.confirmVacancy('unit-1', { basis: 'FIELD_INSPECTION' }, { id: 'inspector-1', role: 'FIELD_INSPECTOR' });

      expect(createVacancy).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ awaitingConfirmation: true, confirmedById: 'inspector-1' }) }),
      );
      // The same writes on the unit: a report settles the flat «شاغرة».
      expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: { unitStatus: 'VACANT', surveyStatus: 'VACANT_CONFIRMED' } }));
      expect(cases.resolveVacancyCasesForUnit).not.toHaveBeenCalled();
      expect(result.casesResolved).toBe(0);
      expect(actions()).toEqual(['UNIT_VACANCY_REPORTED']);
    });

    it.each(['SUPER_ADMIN', 'ADMINISTRATIVE_OFFICER', 'COLLECTOR'] as const)(
      'writes a confirmation when %s calls the flat empty, and closes the case it answers',
      async (role) => {
        const { db, createVacancy } = unitDb(0);
        const { unitVisits, cases, actions } = withSpies(db);

        await unitVisits.confirmVacancy('unit-1', { basis: 'FIELD_INSPECTION' }, { id: 'office-1', role });

        expect(createVacancy).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ awaitingConfirmation: false }) }));
        expect(cases.resolveVacancyCasesForUnit).toHaveBeenCalledWith('unit-1', { id: 'office-1', role });
        expect(actions()).toEqual(['UNIT_VACANCY_CONFIRMED']);
      },
    );

    it.each(['SUPER_ADMIN', 'ADMINISTRATIVE_OFFICER', 'COLLECTOR'] as const)(
      'confirms a report standing from this year when %s calls it empty: approver recorded, basis replaced, the observed day kept',
      async (role) => {
        const standing = row();
        const { db, createVacancy, update } = unitDb(0, { standing });
        const approved = jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve(row({ ...data, confirmedById: 'inspector-1' })),
        );
        (db.unitVacancyConfirmation as Record<string, unknown>).update = approved;
        (db.unit as Record<string, unknown>).findUniqueOrThrow = jest.fn().mockResolvedValue(await update());
        update.mockClear();
        const { unitVisits, cases, actions } = withSpies(db);

        const result = await unitVisits.confirmVacancy('unit-1', { basis: 'DECLARATION_FILED' }, { id: 'office-1', role });

        expect(createVacancy).not.toHaveBeenCalled();
        expect(update).not.toHaveBeenCalled();
        const data = approved.mock.calls[0]![0].data as Record<string, unknown>;
        expect(data).toMatchObject({ awaitingConfirmation: false, approvedById: 'office-1', basis: 'DECLARATION_FILED', notes: 'رأيتها فارغة' });
        expect(data.approvedAt).toBeInstanceOf(Date);
        expect(data).not.toHaveProperty('observedAt');
        expect(result.vacancy).toMatchObject({ awaitingConfirmation: false, approvedById: 'office-1', confirmedById: 'inspector-1' });
        expect(cases.resolveVacancyCasesForUnit).toHaveBeenCalledTimes(1);
        expect(actions()).toEqual(['UNIT_VACANCY_APPROVED']);
      },
    );

    it('refuses an inspector’s second report on a flat already reported this year, with its own code', async () => {
      const { db, createVacancy, update } = unitDb(0, { standing: row() });
      const { unitVisits } = withSpies(db);

      await expect(
        unitVisits.confirmVacancy('unit-1', { basis: 'FIELD_INSPECTION' }, { id: 'inspector-2', role: 'FIELD_INSPECTOR' }),
      ).rejects.toThrow(expect.objectContaining({ code: 'UNIT_VACANCY_ALREADY_REPORTED' }));
      expect(createVacancy).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    });

    it('still refuses a confirming role over a confirmation of this year', async () => {
      const { db, createVacancy } = unitDb(0, { standing: row({ awaitingConfirmation: false }) });
      const { unitVisits } = withSpies(db);

      await expect(
        unitVisits.confirmVacancy('unit-1', { basis: 'FIELD_INSPECTION' }, { id: 'office-1', role: 'COLLECTOR' }),
      ).rejects.toThrow(expect.objectContaining({ code: 'UNIT_VACANCY_ALREADY_CONFIRMED' }));
      expect(createVacancy).not.toHaveBeenCalled();
    });

    it('renews a lapsed confirmation as a report when an inspector finds the flat empty again', async () => {
      const lastYear = new Date(Date.UTC(new Date().getUTCFullYear() - 1, 5, 1, 9));
      const { db, createVacancy } = unitDb(0, { standing: row({ awaitingConfirmation: false, observedAt: lastYear }) });
      const ended = jest.fn().mockResolvedValue({});
      (db.unitVacancyConfirmation as Record<string, unknown>).update = ended;
      const { unitVisits, actions } = withSpies(db);

      await unitVisits.confirmVacancy('unit-1', { basis: 'FIELD_INSPECTION' }, { id: 'inspector-1', role: 'FIELD_INSPECTOR' });

      expect(ended).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ endReason: 'RENEWED' }) }));
      expect(createVacancy).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ awaitingConfirmation: true }) }));
      expect(actions()).toEqual(['UNIT_VACANCY_REPORTED']);
    });
  });

  /*
    The old door, now closed. A PATCH carrying the pair «شاغرة» + «مؤكَّدة
    الشغور» is the exact request the button used to send, and letting it through
    would keep a second way of confirming a vacancy that records no basis and
    cannot be lifted.
  */
  it('refuses the old status-edit route into a vacancy and names the action', async () => {
    const { db, update } = unitDb(0);

    await expect(
      units(db).updateUnit(
        'unit-1',
        { unitStatus: 'VACANT', surveyStatus: 'VACANT_CONFIRMED' },
        actor,
      ),
    ).rejects.toThrow(expect.objectContaining({ code: 'UNIT_VACANCY_USE_CONFIRMATION' }));
    expect(update).not.toHaveBeenCalled();
  });

  it('refuses a status edit while a confirmation is standing', async () => {
    const { db, update } = unitDb(0, {
      standing: { id: 'vac-0', observedAt: new Date('2026-08-01') },
    });

    await expect(
      units(db).updateUnit('unit-1', { unitStatus: 'RENTED' }, actor),
    ).rejects.toThrow(expect.objectContaining({ code: 'UNIT_VACANCY_CONFIRMED_EDIT' }));
    expect(update).not.toHaveBeenCalled();
  });

  it('leaves edits that touch neither status alone, standing vacancy or not', async () => {
    const { db, update } = unitDb(0, {
      unitStatus: 'SEASONAL',
      standing: { id: 'vac-0', observedAt: new Date('2026-08-01') },
    });

    await units(db).updateUnit('unit-1', { presenceMonths: [7, 8] }, actor);
    expect(update).toHaveBeenCalled();
  });

  it('still refuses a plain «شاغرة» status edit while a tenant is recorded', async () => {
    const { db, update } = unitDb(1);

    await expect(
      units(db).updateUnit('unit-1', { unitStatus: 'VACANT' }, actor),
    ).rejects.toThrow(expect.objectContaining({ code: 'UNIT_VACANT_HAS_OCCUPANTS' }));
    expect(update).not.toHaveBeenCalled();
  });
});

/**
 * The undo, which is the half «تأكيد الشغور» never had.
 *
 * What it restores is decided by `vacancyReversal` — covered field by field in
 * `unit-vacancy.spec.ts`. These pin the two rules the service itself owns: a
 * vacancy that is not standing cannot be lifted, and a date before the
 * confirmation is refused rather than quietly rounded.
 */
describe('endVacancy', () => {
  function db(standing: Record<string, unknown> | null) {
    const store: Record<string, unknown> = {
      $transaction: (run: (tx: unknown) => unknown) => run(store),
      unitVacancyConfirmation: {
        findFirst: jest.fn().mockResolvedValue(standing),
        update: jest.fn().mockResolvedValue({ id: 'vac-1' }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          ...(standing ?? {}),
          id: 'vac-1',
          unitId: 'unit-1',
          basis: 'FIELD_INSPECTION',
          notes: null,
          confirmedById: 'staff-1',
          confirmedBy: null,
          endedAt: new Date('2026-09-13'),
          endReason: 'RECORDED_IN_ERROR',
          endNotes: null,
          endedById: 'staff-1',
          endedBy: null,
          createdAt: new Date(),
        }),
      },
      unitVisit: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    return Object.assign(store, {
      // No owner card says «شاغرة» here — see `withdrawOwnerVacancyStatements`.
      buildingUnit: { findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn() },
      propertyEntry: { findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn() },
      unit: {
        count: jest.fn().mockResolvedValue(3),
        findUnique: jest.fn().mockResolvedValue({
          id: 'unit-1',
          buildingId: 'building-1',
          unitCode: '0102',
          unitStatus: 'VACANT',
          surveyStatus: 'VACANT_CONFIRMED',
        }),
        update: jest.fn().mockResolvedValue({
          id: 'unit-1',
          buildingId: 'building-1',
          floor: 1,
          sequence: 2,
          startCol: null,
          endCol: null,
          unitCode: '0102',
          postedNumber: null,
          unitType: 'APARTMENT',
          side: null,
          unitArea: null,
          unitStatus: 'RENTED',
          surveyStatus: 'COMPLETE',
          presenceMonths: [],
          ownerLastStayAt: null,
          vacancyDeclaredAt: null,
          notes: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
    });
  }

  const standing = {
    id: 'vac-1',
    unitId: 'unit-1',
    observedAt: new Date('2026-09-01'),
    previousUnitStatus: 'RENTED',
    previousSurveyStatus: 'COMPLETE',
  };

  it('puts the unit back to what the confirmation replaced', async () => {
    const store = db(standing);

    const result = await visits(store).endVacancy(
      'unit-1',
      { reason: 'RECORDED_IN_ERROR' },
      actor,
    );

    expect(store.unit.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { unitStatus: 'RENTED', surveyStatus: 'COMPLETE' } }),
    );
    expect(result.unit.unitStatus).toBe('RENTED');
  });

  it('leaves the flat occupied-by-someone-unrecorded when it is simply no longer vacant', async () => {
    const store = db(standing);

    await visits(store).endVacancy('unit-1', { reason: 'NO_LONGER_VACANT' }, actor);

    expect(store.unit.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { unitStatus: null, surveyStatus: 'PARTIAL' } }),
    );
  });

  it('refuses when nothing is standing', async () => {
    const store = db(null);

    await expect(
      visits(store).endVacancy('unit-1', { reason: 'RECORDED_IN_ERROR' }, actor),
    ).rejects.toThrow(expect.objectContaining({ code: 'UNIT_NO_STANDING_VACANCY' }));
    expect(store.unit.update).not.toHaveBeenCalled();
  });

  it('refuses a date before the vacancy was observed', async () => {
    const store = db(standing);

    await expect(
      visits(store).endVacancy(
        'unit-1',
        { reason: 'NO_LONGER_VACANT', endedAt: new Date('2026-08-01') },
        actor,
      ),
    ).rejects.toThrow(expect.objectContaining({ code: 'VACANCY_END_BEFORE_CONFIRMATION' }));
    expect(store.unit.update).not.toHaveBeenCalled();
  });
});
