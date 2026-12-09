import { describe, expect, it } from 'vitest';
import {
  LATE_PENALTY_DEFAULT,
  latePenaltyPayload,
  latePenaltyReadout,
  noticePenaltyMark,
  rateText,
  seedRate,
  typedRate,
} from '@/lib/late-penalty-choice';

/* Art. 109's penalty chosen per billing (0134, BF-90): what the form sends, seeds and reads back. */

describe('the typed rate', () => {
  it('reads Latin and Arabic-Indic digits and the Arabic decimal mark, and an empty box as none', () => {
    expect(typedRate('2.5')).toBe(2.5);
    expect(typedRate('٢٫٥')).toBe(2.5);
    expect(typedRate(' 3 ')).toBe(3);
    expect(typedRate('')).toBeUndefined();
    expect(typedRate('x')).toBeNaN();
  });
});

describe('what goes on the wire', () => {
  it('always sends the box, and the rate only while the penalty applies and one is typed', () => {
    expect(latePenaltyPayload(LATE_PENALTY_DEFAULT)).toEqual({ lateFeeApplies: true });
    expect(latePenaltyPayload({ lateFeeApplies: true, latePenaltyPercent: '3' })).toEqual({ lateFeeApplies: true, latePenaltyPercent: 3 });
    expect(latePenaltyPayload({ lateFeeApplies: false, latePenaltyPercent: '3' })).toEqual({ lateFeeApplies: false });
  });
});

describe('seeding the municipality’s rate', () => {
  it('fills an empty rate, never one typed, and nothing before the setting is read', () => {
    expect(seedRate(LATE_PENALTY_DEFAULT, 2)).toBe('2');
    expect(seedRate(LATE_PENALTY_DEFAULT, 2.25)).toBe('2.25');
    expect(seedRate({ lateFeeApplies: true, latePenaltyPercent: '4' }, 2)).toBeNull();
    expect(seedRate(LATE_PENALTY_DEFAULT, null)).toBeNull();
    expect(seedRate(LATE_PENALTY_DEFAULT, undefined)).toBeNull();
  });

  it('writes a rate without trailing zeros', () => {
    expect(rateText(3)).toBe('3');
    expect(rateText(2.5)).toBe('2.5');
  });
});

describe('the review’s words', () => {
  it('says none, the typed rate, or the municipality’s when nothing readable is typed', () => {
    expect(latePenaltyReadout({ lateFeeApplies: false, latePenaltyPercent: '3' })).toEqual({ kind: 'none' });
    expect(latePenaltyReadout({ lateFeeApplies: true, latePenaltyPercent: '٣' })).toEqual({ kind: 'rate', rate: '3' });
    expect(latePenaltyReadout(LATE_PENALTY_DEFAULT)).toEqual({ kind: 'municipal' });
  });
});

describe('«إشعارات الرسوم»’s mark', () => {
  it('marks a notice with no penalty, or with another rate than the setting’s, and nothing else', () => {
    expect(noticePenaltyMark({ lateFeeApplies: false, latePenaltyPercent: 2 }, 2)).toEqual({ kind: 'none' });
    expect(noticePenaltyMark({ lateFeeApplies: true, latePenaltyPercent: 3 }, 2)).toEqual({ kind: 'rate', rate: '3' });
    expect(noticePenaltyMark({ lateFeeApplies: true, latePenaltyPercent: 2 }, 2)).toBeNull();
    // An older server sends neither field: read as on, at the setting.
    expect(noticePenaltyMark({}, 2)).toBeNull();
    // The setting not read: only «بلا غرامة» can be said.
    expect(noticePenaltyMark({ lateFeeApplies: true, latePenaltyPercent: 3 }, null)).toBeNull();
    expect(noticePenaltyMark({ lateFeeApplies: false }, null)).toEqual({ kind: 'none' });
  });
});
