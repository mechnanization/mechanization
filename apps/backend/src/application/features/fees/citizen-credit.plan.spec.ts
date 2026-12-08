import { pairCredits } from './citizen-credit.plan';

describe('pairCredits (BF-74)', () => {
  it('pays each charge from the oldest credit with something left, splitting across credits and charges', () => {
    const pairs = pairCredits(
      [
        { creditId: 'old', balance: 100 },
        { creditId: 'new', balance: 300 },
      ],
      [
        { chargeId: 'a', amount: 150 },
        { chargeId: 'b', amount: 200 },
      ],
    );
    expect(pairs).toEqual([
      { creditId: 'old', chargeId: 'a', amount: 100 },
      { creditId: 'new', chargeId: 'a', amount: 50 },
      { creditId: 'new', chargeId: 'b', amount: 200 },
    ]);
  });

  it('skips a spent credit, and throws rather than pay a charge with credit that is not there', () => {
    expect(pairCredits([{ creditId: 'spent', balance: 0 }, { creditId: 'c', balance: 10 }], [{ chargeId: 'a', amount: 10 }])).toEqual([
      { creditId: 'c', chargeId: 'a', amount: 10 },
    ]);
    expect(() => pairCredits([{ creditId: 'c', balance: 5 }], [{ chargeId: 'a', amount: 10 }])).toThrow(/ran out/);
  });
});
