import { describe, expect, it } from 'vitest';
import {
  adminCreateCitizenSubmissionSchema,
  buildCitizenPayload,
  partialPropertyEntrySchema,
  propertyEntrySchema,
  type ImportUnitType,
} from './index';

/**
 * «نوع الوحدة» on a citizen's cards (BF-23, 0128): a unit line and a منزل carry a type from the list beside
 * their base, in the strict schema and its partial twin, through the submission's shaping, and from the
 * import's column by name. The server resolves the base from the type; these only carry it.
 */
const TYPE = '5f0c6a1e-2b7d-4c3a-9e8f-1a2b3c4d5e6f';
const line = (over: Record<string, unknown> = {}) => ({ unitType: 'SHOP', floor: '0', unitArea: '40', ...over });

describe('a card’s unit type', () => {
  it('rides on a مبنى line with or without a type, strict and partial', () => {
    const card = (units: unknown[]) => ({ occupancyType: 'OWNER', propertyType: 'BUILDING', propertyNumber: '12', units });
    const typed = propertyEntrySchema.parse(card([line({ unitTypeId: TYPE }), line()])) as { units: Array<Record<string, unknown>> };
    expect(typed.units.map((unit) => unit.unitTypeId)).toEqual([TYPE, undefined]);
    const partial = partialPropertyEntrySchema.parse(card([line({ unitTypeId: TYPE })]));
    expect(partial.units?.[0]?.unitTypeId).toBe(TYPE);
    expect(() => propertyEntrySchema.parse(card([line({ unitTypeId: 'not-an-id' })]))).toThrow();
  });

  it('rides on a منزل, is dropped from a أرض, and survives the submission’s shaping', () => {
    const house = { occupancyType: 'OWNER', propertyType: 'HOUSE', propertyNumber: '12', unitArea: '150', unitStatus: 'OWNER_OCCUPIED', unitTypeId: TYPE };
    expect((propertyEntrySchema.parse(house) as Record<string, unknown>).unitTypeId).toBe(TYPE);
    expect(partialPropertyEntrySchema.parse(house).unitTypeId).toBe(TYPE);
    const land = { occupancyType: 'OWNER', propertyType: 'LAND', propertyNumber: '13', landType: 'AGRICULTURAL', unitArea: '500', shares: '2400', unitTypeId: TYPE };
    expect((propertyEntrySchema.parse(land) as Record<string, unknown>).unitTypeId).toBeUndefined();

    const submission = adminCreateCitizenSubmissionSchema.parse({
      personal: {
        firstName: 'Jean',
        middleName: 'Paul',
        lastName: 'Xavier',
        motherName: 'Marie',
        gender: 'MALE',
        isLebanese: false,
        nationality: 'FR',
        residentStatus: 'DISPLACED',
        identityDocNumber: 'T1234567',
      },
      contact: { phone: '+96177000000', whatsappSameAsPhone: true, maritalStatus: 'SINGLE', actualHouseholdMembers: 1, totalRegisteredMembers: 1 },
      flags: [],
      properties: [house, land],
    });
    const cards = submission.properties as Array<Record<string, unknown>>;
    expect(cards.map((card) => card.unitTypeId)).toEqual([TYPE, undefined]);
  });
});

describe('the import’s «نوع الوحدة» column', () => {
  const types: ImportUnitType[] = [
    { id: 'old', nameAr: 'مسجد', nameEn: 'Mosque', baseType: 'OFFICE', isActive: false },
    { id: TYPE, nameAr: 'مسجد', nameEn: 'Mosque', baseType: 'OFFICE', isActive: true },
    { id: 'hall', nameAr: 'قاعة', nameEn: null, baseType: 'OFFICE', isActive: true },
  ];
  const unitOf = (unitType: string, list: readonly ImportUnitType[] = types) =>
    (buildCitizenPayload({ propertyType: 'مبنى', occupancyType: 'مالك', unitType, unitFloor: '0', unitArea: '90' }, { unitTypes: list }) as {
      properties: Array<{ units: Array<Record<string, unknown>> }>;
    }).properties[0]!.units[0]!;

  it('reads a type by its Arabic or English name, an active one first, with its id and base', () => {
    expect(unitOf('مسجد')).toMatchObject({ unitType: 'OFFICE', unitTypeId: TYPE });
    expect(unitOf('mosque')).toMatchObject({ unitType: 'OFFICE', unitTypeId: TYPE });
    expect(unitOf('قاعة')).toMatchObject({ unitType: 'OFFICE', unitTypeId: 'hall' });
  });

  it('still reads a base by its label, with no id, and with no list at all', () => {
    expect(unitOf('محل تجاري')).toEqual(expect.objectContaining({ unitType: 'SHOP' }));
    expect(unitOf('محل تجاري')).not.toHaveProperty('unitTypeId');
    expect(unitOf('محل تجاري', [])).toEqual(expect.objectContaining({ unitType: 'SHOP' }));
  });
});
