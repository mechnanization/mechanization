import { propertiesOf } from './payment-settlement.service';

/*
  The receipt's list of parcels and units. The settlement rule itself
  (`planBulkSettlement`) is tested beside it in shared-schemas,
  `payment-settlement.test.ts` (audit ARCH-22).
*/

describe('propertiesOf', () => {
  it('lists each parcel and unit once, and nothing for a flat charge', () => {
    expect(propertiesOf(null)).toEqual([]);
    const line = { propertyNumber: '123', propertyType: 'BUILDING', unitType: 'APARTMENT', unitArea: 120, unitCode: 'A-2' };
    expect(
      propertiesOf({
        basis: 'PER_UNIT',
        rate: 1,
        unitCount: 2,
        totalArea: 240,
        excludedUnitCount: 0,
        heldUnitCount: 0,
        uninhabitableUnitCount: 0,
        sharedUnitCount: 0,
        coOwnerPaidUnitCount: 0,
        exemptUnitCount: 0,
        lines: [line, line, { ...line, unitCode: 'A-3' }],
      } as never),
    ).toEqual([
      { propertyNumber: '123', unitType: 'APARTMENT', unitCode: 'A-2' },
      { propertyNumber: '123', unitType: 'APARTMENT', unitCode: 'A-3' },
    ]);
  });
});
