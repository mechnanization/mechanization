import { describe, expect, it } from 'vitest';
import {
  FEE_BEARER,
  FEE_PAYER_PRESET,
  FEE_PAYER_PRESETS,
  OCCUPANCY_TYPE,
  OCCUPIED_BY_OTHERS,
  UNIT_STATUS,
  defaultUnitStates,
  feeScopeWarnings,
  feeUnitState,
  payerOf,
  payerRoleOfCard,
  payerPresetOf,
  unitPayer,
  type FeeBearer,
} from './index';

/**
 * The payer table (BF-20, docs/billing-charges-plan.md §4): one rule for who
 * pays each unit state, which the server's assessment, the wizard and the
 * preview read.
 */
describe('the payer table', () => {
  it.each([
    // state, under OCCUPANT, under OWNER
    ['OWNER_OCCUPIED', 'owner', 'owner'],
    ['RENTED', 'tenant', 'owner'],
    ['FREE_OCCUPIED', 'freeOccupant', 'owner'],
    ['SEASONAL', 'owner', 'owner'],
    ['VACANT', 'owner', 'owner'],
    ['UNDER_CONSTRUCTION', 'owner', 'owner'],
  ] as const)('names the payer of a %s unit under each bearer', (state, occupant, owner) => {
    expect(unitPayer(state, 'OCCUPANT')).toBe(occupant);
    expect(unitPayer(state, 'OWNER')).toBe(owner);
  });

  it('covers every unit state', () => {
    expect(UNIT_STATUS).toHaveLength(6);
  });

  it('charges nobody for a state the notice leaves out', () => {
    expect(payerOf('VACANT', { bearer: 'OCCUPANT' })).toBe('nobody');
    expect(payerOf('RENTED', { bearer: 'OCCUPANT', unitStates: ['FREE_OCCUPIED'] })).toBe('nobody');
    expect(payerOf('RENTED', { bearer: 'OCCUPANT', unitStates: ['RENTED'] })).toBe('tenant');
    expect(payerOf('VACANT', { bearer: 'OCCUPANT', unitStates: ['VACANT'] })).toBe('owner');
    expect(payerOf('VACANT', { bearer: 'OWNER' })).toBe('owner');
  });

  /*
    The rule `bearsFee` held before BF-20, written out once more: the payer
    table must charge exactly the cards it charged, for every card and state.
  */
  const before = (occupancyType: string, unitStatus: string | null, bearer: FeeBearer) => {
    if (bearer === 'OWNER') return occupancyType === 'OWNER';
    if (occupancyType !== 'OWNER') return true;
    return !(unitStatus != null && (OCCUPIED_BY_OTHERS as readonly string[]).includes(unitStatus));
  };

  it.each(FEE_BEARER.flatMap((bearer) => OCCUPANCY_TYPE.flatMap((card) => [null, ...UNIT_STATUS].map((status) => [bearer, card, status] as const))))(
    'under %s, a %s card on a unit marked %s bears it exactly as before',
    (bearer, card, status) => {
      const unit = { occupancyType: card, unitStatus: status };
      // A tenant's or a شاغل بتسامح's own card carries no status: its state is its capacity.
      const bears = unitPayer(feeUnitState(unit), bearer) === payerRoleOfCard(card);
      expect(bears).toBe(before(card, status, bearer));
    },
  );
});

describe('the presets of «من يدفع»', () => {
  it.each(FEE_PAYER_PRESET)('%s round-trips through payerPresetOf', (preset) => {
    const { bearer, unitStates } = FEE_PAYER_PRESETS[preset];
    expect(payerPresetOf(bearer, unitStates)).toBe(preset);
  });

  it('reads a notice that named no states as its bearer’s own preset', () => {
    expect(payerPresetOf('OCCUPANT')).toBe('ACTUAL_OCCUPANT');
    expect(payerPresetOf('OWNER', null)).toBe('OWNER');
  });

  it('stores each preset as the controls before it did: no states where they are the bearer’s own', () => {
    expect(FEE_PAYER_PRESETS.ACTUAL_OCCUPANT.unitStates).toEqual(defaultUnitStates('OCCUPANT'));
    expect(FEE_PAYER_PRESETS.OWNER.unitStates).toEqual(defaultUnitStates('OWNER'));
    // «الشاغرة» under the owner was the details step's «الوحدات المشمولة: الشاغرة» under «المالك».
    expect(FEE_PAYER_PRESETS.VACANT_UNITS).toEqual({ bearer: 'OWNER', unitStates: ['VACANT', 'UNDER_CONSTRUCTION'] });
  });

  it('is a custom choice for any other pair, in any order of ticking', () => {
    expect(payerPresetOf('OCCUPANT', ['RENTED', 'FREE_OCCUPIED'])).toBeNull();
    expect(payerPresetOf('OWNER', ['RENTED'])).toBeNull();
    expect(payerPresetOf('OCCUPANT', ['VACANT', 'UNDER_CONSTRUCTION'])).toBeNull();
    expect(payerPresetOf('OCCUPANT', ['SEASONAL', 'FREE_OCCUPIED', 'RENTED', 'OWNER_OCCUPIED'])).toBe('ACTUAL_OCCUPANT');
  });

  it('pays each preset’s units to the role its name says', () => {
    const paid = (preset: (typeof FEE_PAYER_PRESET)[number]) =>
      Object.fromEntries(UNIT_STATUS.map((state) => [state, payerOf(state, FEE_PAYER_PRESETS[preset])]));
    expect(paid('ACTUAL_OCCUPANT')).toEqual({
      OWNER_OCCUPIED: 'owner',
      RENTED: 'tenant',
      FREE_OCCUPIED: 'freeOccupant',
      SEASONAL: 'owner',
      VACANT: 'nobody',
      UNDER_CONSTRUCTION: 'nobody',
    });
    expect(Object.values(paid('OWNER')).every((payer) => payer === 'owner')).toBe(true);
    expect(Object.entries(paid('TENANTS_ONLY')).filter(([, payer]) => payer !== 'nobody')).toEqual([['RENTED', 'tenant']]);
    expect(Object.entries(paid('FREE_OCCUPANTS_ONLY')).filter(([, payer]) => payer !== 'nobody')).toEqual([
      ['FREE_OCCUPIED', 'freeOccupant'],
    ]);
    expect(Object.entries(paid('VACANT_UNITS')).filter(([, payer]) => payer !== 'nobody')).toEqual([
      ['VACANT', 'owner'],
      ['UNDER_CONSTRUCTION', 'owner'],
    ]);
  });

  it.each([
    ['ACTUAL_OCCUPANT', []],
    ['OWNER', []],
    ['TENANTS_ONLY', ['STATE_LEFT_OUT']],
    ['FREE_OCCUPANTS_ONLY', ['STATE_LEFT_OUT']],
    ['VACANT_UNITS', ['STATE_LEFT_OUT']],
  ] as const)('asks the %s preset to confirm %j, as the same choice was asked before', (preset, warnings) => {
    const { bearer, unitStates } = FEE_PAYER_PRESETS[preset];
    expect(feeScopeWarnings({ basis: 'PER_UNIT', bearer, unitStates })).toEqual(warnings);
  });
});
