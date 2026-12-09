import { describe, expect, it } from 'vitest';
import { chargeCitizenSchema, feeNoticePreviewSchema, latePenaltyPercentSchema, systemSettingsSchema } from './fee.schema';

/*
  BF-89: art. 109's penalty chosen per billing (0134). Both fields are optional, so a client that sends neither
  is read as before (the type's switch, the municipality's rate); the rate is above 0, at most 100, two decimals.
*/

const CITIZEN = '11111111-1111-4111-8111-111111111111';
const charge = (over: Record<string, unknown> = {}) => ({
  citizenId: CITIZEN,
  title: 'رسم ترخيص',
  amount: 100_000,
  dueDate: '2027-01-31',
  clientRequestId: '22222222-2222-4222-8222-222222222222',
  ...over,
});
const notice = (over: Record<string, unknown> = {}) => ({
  title: 'رسم سنوي',
  amount: 100_000,
  basis: 'FLAT',
  bearer: 'OCCUPANT',
  frequency: 'ANNUALLY',
  targetType: 'INDIVIDUAL_CITIZEN',
  targetCitizenId: CITIZEN,
  dueDate: '2027-01-31',
  ...over,
});

describe('the rate', () => {
  it('takes 2, 3 and 2.5', () => {
    for (const rate of [2, 3, 2.5, 100]) expect(latePenaltyPercentSchema.safeParse(rate).success).toBe(true);
  });

  it('refuses 0, a negative, above 100 and three decimals', () => {
    for (const rate of [0, -1, 100.01, 2.125]) expect(latePenaltyPercentSchema.safeParse(rate).success).toBe(false);
  });

  it('refuses a string', () => {
    expect(latePenaltyPercentSchema.safeParse('3').success).toBe(false);
  });
});

describe('a one-off charge', () => {
  it('sends neither, as an older screen does', () => {
    const parsed = chargeCitizenSchema.parse(charge());
    expect(parsed.lateFeeApplies).toBeUndefined();
    expect(parsed.latePenaltyPercent).toBeUndefined();
  });

  it('carries the choice and the rate', () => {
    expect(chargeCitizenSchema.parse(charge({ lateFeeApplies: false }))).toMatchObject({ lateFeeApplies: false });
    expect(chargeCitizenSchema.parse(charge({ latePenaltyPercent: 3 }))).toMatchObject({ latePenaltyPercent: 3 });
  });

  it('refuses a rate out of bounds', () => {
    expect(chargeCitizenSchema.safeParse(charge({ latePenaltyPercent: 0 })).success).toBe(false);
  });
});

describe('a notice', () => {
  it('carries the choice and the rate, and sends neither by default', () => {
    expect(feeNoticePreviewSchema.parse(notice({ lateFeeApplies: false, latePenaltyPercent: 3 }))).toMatchObject({
      lateFeeApplies: false,
      latePenaltyPercent: 3,
    });
    const plain = feeNoticePreviewSchema.parse(notice());
    expect('lateFeeApplies' in plain && plain.lateFeeApplies !== undefined).toBe(false);
  });

  it('refuses a rate above 100', () => {
    expect(feeNoticePreviewSchema.safeParse(notice({ latePenaltyPercent: 150 })).success).toBe(false);
  });
});

describe('the setting', () => {
  it('is optional and bounded like the rate', () => {
    expect(systemSettingsSchema.safeParse({}).success).toBe(true);
    expect(systemSettingsSchema.parse({ latePenaltyPercent: 3 })).toMatchObject({ latePenaltyPercent: 3 });
    expect(systemSettingsSchema.safeParse({ latePenaltyPercent: 0 }).success).toBe(false);
  });
});
