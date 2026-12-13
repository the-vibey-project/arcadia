import { describe, expect, it } from 'vitest';
import { BudgetGuard, usdToMicros, type Reservation } from '../src';

const take = (guard: BudgetGuard, micros: number): Reservation => {
  const reservation = guard.reserve(micros);
  if (!reservation) throw new Error('expected the reservation to fit');
  return reservation;
};

describe('BudgetGuard', () => {
  it('reserves while the cap allows', () => {
    const guard = new BudgetGuard(1_000_000);
    expect(guard.reserve(400_000)).not.toBeNull();
    expect(guard.reserve(500_000)).not.toBeNull();
    expect(guard.reserve(200_000)).toBeNull();
    expect(guard.remainingMicros).toBe(100_000);
  });

  it('settles the actual cost', () => {
    const guard = new BudgetGuard(1_000_000);
    guard.settle(take(guard, 500_000), 120_000);
    expect(guard.spentMicros).toBe(120_000);
    expect(guard.remainingMicros).toBe(880_000);
  });

  it('settles above the reservation', () => {
    const guard = new BudgetGuard(100);
    guard.settle(take(guard, 50), 150);
    expect(guard.spentMicros).toBe(150);
    expect(guard.remainingMicros).toBe(0);
  });

  it('releases an unused reservation', () => {
    const guard = new BudgetGuard(100);
    guard.release(take(guard, 80));
    expect(guard.remainingMicros).toBe(100);
    expect(guard.spentMicros).toBe(0);
  });

  it('refuses settling twice', () => {
    const guard = new BudgetGuard(100);
    const r = take(guard, 10);
    guard.settle(r, 5);
    expect(() => {
      guard.settle(r, 5);
    }).toThrow('reservation already closed');
    expect(() => {
      guard.release(r);
    }).toThrow('reservation already closed');
  });

  it('rejects a negative or non-integer amount', () => {
    expect(() => new BudgetGuard(-1)).toThrow(RangeError);
    const guard = new BudgetGuard(100);
    expect(() => {
      guard.reserve(1.5);
    }).toThrow(RangeError);
    const r = take(guard, 1);
    expect(() => {
      guard.settle(r, -2);
    }).toThrow(RangeError);
  });

  it('converts dollars', () => {
    expect(usdToMicros(0.3375)).toBe(337_500);
    expect(usdToMicros(5)).toBe(5_000_000);
  });
});
