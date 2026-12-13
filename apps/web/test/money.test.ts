import { describe, expect, it } from 'vitest';
import { formatDollars } from '../lib/money';

describe('formatDollars', () => {
  it('shows whole dollars without cents', () => {
    expect(formatDollars(12000)).toBe('$120');
  });

  it('groups thousands', () => {
    expect(formatDollars(120000)).toBe('$1,200');
    expect(formatDollars(480000)).toBe('$4,800');
  });

  it('keeps cents when there are some', () => {
    expect(formatDollars(1999)).toBe('$19.99');
  });
});
