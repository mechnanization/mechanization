import { planCarryForward, type CarryForwardInput } from './carry-forward.plan';
import type { PlanCard, PlanPerson, PlanRegistration } from './citizen-merge.plan';

/**
 * BF-62's planner: an earlier filing's open cards onto the filing just attached,
 * by «دمج ملفين»'s rules. The filing's own writes are `citizen-filing.integration.spec.ts`;
 * here, each decision on its own.
 */

const at = (day: number) => new Date(Date.UTC(2026, 0, day, 9, 0, 0));

const person: PlanPerson = {
  id: 'P',
  isActive: true,
  referenceNumber: 'CF-2601-PPPPPP',
  firstName: 'Jean',
  middleName: 'Paul',
  lastName: 'Test',
  motherName: null,
  phone: null,
  whatsapp: null,
  hasNoPhone: false,
  contactPhone: null,
  gender: null,
  nationality: null,
  isLebanese: false,
  residencyNumber: null,
  residentStatus: null,
  identityDocType: 'PASSPORT',
  identityDocNumber: 'P123',
  civilRecordNumber: null,
  maritalStatus: null,
  bloodType: null,
  totalRegisteredMembers: null,
  actualHouseholdMembers: null,
  residence: 'RESIDENT',
  residencePlace: null,
  livesAbroad: null,
  localContactName: null,
  localContactPhone: null,
};

const registration = (id: string, day: number): PlanRegistration => ({
  id,
  citizenId: 'P',
  submittedAt: at(day),
  createdById: null,
  referenceNumber: `REG-${id}`,
  status: 'PENDING',
  flaggedFields: [],
});

const row = (id: string, unitId: string) => ({
  id,
  unitId,
  unitType: 'APARTMENT',
  unitStatus: 'OWNER_OCCUPIED',
  endedAt: null as Date | null,
  endReason: null as string | null,
  createdAt: at(1),
});

const card = (over: Partial<PlanCard> & { id: string; registrationId: string }): PlanCard => ({
  filedRegistrationId: null,
  createdAt: at(1),
  endedAt: null,
  occupancyType: 'OWNER',
  propertyType: 'BUILDING',
  buildingId: 'B1',
  propertyNumber: '45',
  unitStatus: null,
  landlordCitizenId: null,
  minted: false,
  units: [],
  ...over,
});

function input(cards: PlanCard[], over: Partial<CarryForwardInput> = {}): CarryForwardInput {
  const formOrder = new Map(
    ['R1', 'R2'].map((id) => [
      id,
      cards.filter((entry) => entry.registrationId === id && !entry.endedAt).map((entry) => ({ id: entry.id, rows: entry.units.map((r) => r.id) })),
    ]),
  );
  return {
    person,
    newRegistrationId: 'R2',
    registrations: [registration('R1', 1), registration('R2', 20)],
    cards,
    formOrder,
    linkWrittenCardIds: new Set(),
    unitCode: (unitId) => `CODE-${unitId}`,
    buildingCode: () => 'B-1',
    singleUnitOf: () => null,
    ...over,
  };
}

describe('planCarryForward', () => {
  it('is empty when no earlier filing holds a current card', () => {
    const plan = planCarryForward(
      input([card({ id: 'C-old', registrationId: 'R1', endedAt: at(5) }), card({ id: 'C-new', registrationId: 'R2' })]),
    );
    expect(plan.empty).toBe(true);
    expect(plan.refusal).toBeNull();
  });

  it('moves an earlier card the new filing does not restate, and remembers the filing it came from', () => {
    const plan = planCarryForward(
      input([
        card({ id: 'C-old', registrationId: 'R1', units: [row('r1', 'U1')] }),
        card({ id: 'C-new', registrationId: 'R2', units: [row('r2', 'U2')] }),
      ]),
    );
    expect(plan.refusal).toBeNull();
    expect(plan.cardMoves.map((move) => [move.cardId, move.toRegistrationId, move.filedRegistrationIdAfter])).toEqual([
      ['C-old', 'R2', 'R1'],
    ]);
    expect(plan.rowEnds).toEqual([]);
  });

  it('ends the earlier copy of a flat restated in the same role, and the card left with no row', () => {
    const plan = planCarryForward(
      input([
        card({ id: 'C-old', registrationId: 'R1', units: [row('r1', 'U1')] }),
        card({ id: 'C-new', registrationId: 'R2', units: [row('r2', 'U1')] }),
      ]),
    );
    expect(plan.refusal).toBeNull();
    expect(plan.rowEnds.map((end) => end.rowId)).toEqual(['r1']);
    expect(plan.cardEnds).toEqual([{ cardId: 'C-old', reason: 'RECORDED_IN_ERROR' }]);
  });

  it('refuses an owner on one filing and a tenant on the other, naming the flat', () => {
    const plan = planCarryForward(
      input([
        card({ id: 'C-old', registrationId: 'R1', units: [row('r1', 'U1')] }),
        card({ id: 'C-new', registrationId: 'R2', occupancyType: 'TENANT', units: [row('r2', 'U1')] }),
      ]),
    );
    expect(plan.refusal).toEqual({ reason: 'ROLE', params: { hasLabel: 'yes', label: 'CODE-U1', count: 0, max: 0 } });
  });

  it('refuses ending an earlier copy a tenant’s link wrote', () => {
    const plan = planCarryForward(
      input(
        [
          card({ id: 'C-old', registrationId: 'R1', units: [row('r1', 'U1')] }),
          card({ id: 'C-new', registrationId: 'R2', units: [row('r2', 'U1')] }),
        ],
        { linkWrittenCardIds: new Set(['C-old']) },
      ),
    );
    expect(plan.refusal?.reason).toBe('LINK');
  });
});
