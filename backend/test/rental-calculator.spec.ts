import {
  calculateLineAmount,
  calculateRentalDuration,
  RentalRuleConfig,
} from '../src/common/utils/rental-calculator.util';

describe('rental-calculator.util', () => {
  const defaultRules: RentalRuleConfig = {
    baseDayHours: 24,
    graceHours: 2,
    minRentalDays: 1,
  };

  const base = new Date('2026-12-01T10:00:00.000Z');
  const addHours = (hours: number) =>
    new Date(base.getTime() + hours * 60 * 60 * 1000);

  it('charges minimum 1 day for durations between 0 and 26 hours (inclusive)', () => {
    expect(calculateRentalDuration(base, addHours(0.5), defaultRules).billedDays).toBe(1);
    expect(calculateRentalDuration(base, addHours(1), defaultRules).billedDays).toBe(1);
    expect(calculateRentalDuration(base, addHours(24), defaultRules).billedDays).toBe(1);
    expect(calculateRentalDuration(base, addHours(26), defaultRules).billedDays).toBe(1);
  });

  it('charges 2 days between >26 hours and 50 hours (inclusive)', () => {
    expect(calculateRentalDuration(base, addHours(26.1), defaultRules).billedDays).toBe(2);
    expect(calculateRentalDuration(base, addHours(48), defaultRules).billedDays).toBe(2);
    expect(calculateRentalDuration(base, addHours(50), defaultRules).billedDays).toBe(2);
  });

  it('charges 3 days between >50 hours and 74 hours (inclusive)', () => {
    expect(calculateRentalDuration(base, addHours(50.1), defaultRules).billedDays).toBe(3);
    expect(calculateRentalDuration(base, addHours(72), defaultRules).billedDays).toBe(3);
    expect(calculateRentalDuration(base, addHours(74), defaultRules).billedDays).toBe(3);
  });

  it('charges 4 days after 74 hours', () => {
    expect(calculateRentalDuration(base, addHours(74.5), defaultRules).billedDays).toBe(4);
  });

  it('calculates line amount accurately', () => {
    expect(calculateLineAmount(2, 3, 250)).toBe(1500);
  });
});
