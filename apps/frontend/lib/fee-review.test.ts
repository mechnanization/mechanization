import { describe, expect, it } from 'vitest';
import type { FeeNoticePreviewResult, FeePreviewPayerRow } from '@mechanization/shared-schemas';
import { chargedUnitsOf, partText, payersCsv, reviewSentence } from '@/lib/fee-review';
import { emptyNotice } from '@/lib/claim-draft';

const result = (over: Partial<FeeNoticePreviewResult> = {}): FeeNoticePreviewResult =>
  ({
    targetedCitizens: 1_300,
    billedCitizens: 1_240,
    sharedBills: 0,
    chargedUnits: 1_612,
    expectedRevenue: 412_000_000,
    currency: 'LBP',
    brackets: [],
    notCharged: {},
    chargedElsewhere: [],
    outsideTable: [],
    unassessable: [],
    people: { reached: 1_300, charged: 1_240, notBilled: 60, onlyAsCoOwner: 3, notBilledByReason: [] },
    breakdowns: {
      byRole: [],
      byUnitType: [
        { key: 'APARTMENT', units: 1_500, amount: 380_000_000 },
        { key: 'SHOP', units: 112, amount: 32_000_000 },
      ],
      byPropertyKind: [],
      byState: [],
      byZone: [],
    },
    leftOut: [],
    conflicts: [],
    duplicates: [],
    ...over,
  }) as unknown as FeeNoticePreviewResult;

const draft = { ...emptyNotice(), title: ' النظافة ', dueDate: '2027-01-31', frequency: 'ANNUALLY' as const };

describe('the units a notice charges', () => {
  it('are the preview’s own count, read and never summed on the screen: the breakdowns do not decide it', () => {
    expect(chargedUnitsOf(result())).toBe(1_612);
    expect(chargedUnitsOf(result({ chargedUnits: 1_000 }))).toBe(1_000);
  });

  it('are unknown under FLAT, which charges a person and has no unit to count', () => {
    expect(chargedUnitsOf(result({ chargedUnits: null }))).toBeNull();
  });
});

describe('the sentence that opens the review', () => {
  it('says what is issued, to how many, for how many units, for how much, due when and how often', () => {
    expect(reviewSentence(draft, result())).toEqual({
      variant: 'units',
      title: 'النظافة',
      people: 1_240,
      units: 1_612,
      total: 412_000_000,
      dueDate: '2027-01-31',
      repeats: 'ANNUALLY',
    });
  });

  it('leaves the units out under FLAT, and says nothing of repeating for a one-off notice', () => {
    const flat = result({ chargedUnits: null, breakdowns: { byRole: [], byUnitType: [], byPropertyKind: [], byState: [], byZone: [] } });
    expect(reviewSentence({ ...draft, frequency: 'ONCE' }, flat)).toMatchObject({ variant: 'flat', repeats: null });
  });

  it('is the sentence of a notice that bills nobody when no one is charged, whatever else it reaches', () => {
    const nobody = result({ people: { reached: 40, charged: 0, notBilled: 40, onlyAsCoOwner: 0, notBilledByReason: [] } });
    expect(reviewSentence(draft, nobody).variant).toBe('none');
  });

  it('takes every figure from the preview, and only the name, the due date and the frequency from the draft', () => {
    const changed = reviewSentence({ ...draft, amount: '999', basis: 'PER_AREA' }, result());
    expect(changed.total).toBe(412_000_000);
    expect(changed.people).toBe(1_240);
  });
});

describe('a part of a unit', () => {
  it('is said as a fraction when it is a part, and not at all when the person pays the unit whole', () => {
    expect(partText({ numerator: 1, denominator: 3 })).toBe('1/3');
    expect(partText({ numerator: 1, denominator: 1 })).toBeNull();
  });
});

describe('the payer list as a file', () => {
  const words = {
    name: 'Name',
    units: 'Units',
    amount: 'Amount',
    roles: 'Role',
    role: { owner: 'Owner', tenant: 'Tenant', freeOccupant: 'Free occupant', ownerOfEmpty: 'Owner of an empty unit' },
    separator: ' / ',
  };
  const rows: FeePreviewPayerRow[] = [
    { citizenId: 'a', name: 'علي نور', units: 2, amount: 11_500_000, roles: ['owner', 'ownerOfEmpty'] },
    { citizenId: 'b', name: '=HYPERLINK("http://x")', units: 1, amount: 10_000_000, roles: ['tenant'] },
  ];

  it('has a header and a row each, with the roles worded, behind the BOM Excel needs for Arabic', () => {
    const csv = payersCsv(rows, words);
    expect(csv.startsWith('﻿')).toBe(true);
    const lines = csv.slice(1).trim().split('\n');
    expect(lines[0]).toBe('"Name","Units","Amount","Role"');
    expect(lines[1]).toBe('"علي نور","2","11500000","Owner / Owner of an empty unit"');
  });

  it('holds back a formula typed as a name, so a spreadsheet never runs it', () => {
    const line = payersCsv(rows, words).slice(1).trim().split('\n')[2]!;
    expect(line.startsWith(`"'=HYPERLINK`)).toBe(true);
    expect(line).not.toMatch(/^"=/);
  });

  it('carries no رقم مرجعي: the row has none to carry', () => {
    expect(payersCsv(rows, words)).not.toMatch(/REF|مرجعي/);
  });
});
