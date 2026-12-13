// The R2 free plan stores 10 GB for the whole account; the plan keeps every bucket under 8 GB
// together. Sizes come from `wrangler r2 bucket info --json`, which prints them as text.
import { describe, expect, it } from 'vitest';
import { R2_BUDGET_BYTES, budgetReport, parseSize } from '../lib/r2-budget';

describe('parseSize', () => {
  it('reads the decimal units wrangler prints', () => {
    expect(parseSize('0 B')).toBe(0);
    expect(parseSize('512 B')).toBe(512);
    expect(parseSize('1.5 kB')).toBe(1500);
    expect(parseSize('1.29 GB')).toBe(1.29e9);
    expect(parseSize('1,024 MB')).toBe(1.024e9);
    expect(parseSize('2 TB')).toBe(2e12);
  });

  it('refuses text it does not understand, rather than guess a size', () => {
    expect(() => parseSize('about a gigabyte')).toThrow(/size/);
    expect(() => parseSize('3 GiB')).toThrow(/size/);
  });
});

describe('budgetReport', () => {
  it('passes while the buckets together stay under 8 GB', () => {
    const report = budgetReport([
      { name: 'arcadia-premium', bytes: 1.29e9, objects: 1491 },
      { name: 'podcast-audio', bytes: 2e9, objects: 40 },
    ]);
    expect(R2_BUDGET_BYTES).toBe(8e9);
    expect(report.totalBytes).toBe(3.29e9);
    expect(report.verdict).toBe('within');
    expect(report.lines).toEqual([
      'arcadia-premium    1.29 GB  1491 objects',
      'podcast-audio      2.00 GB  40 objects',
      'total              3.29 GB  of 8.00 GB (41%)',
    ]);
  });

  it('fails once the total passes the budget', () => {
    const report = budgetReport([
      { name: 'a', bytes: 5e9, objects: 1 },
      { name: 'b', bytes: 3.5e9, objects: 1 },
    ]);
    expect(report.verdict).toBe('over');
  });

  it('says it measured nothing when every bucket reads empty', () => {
    // wrangler reads sizes from the analytics API and prints "0 B" when it cannot.
    const report = budgetReport([
      { name: 'arcadia-premium', bytes: 0, objects: 0 },
      { name: 'arcadia-premium-preview', bytes: 0, objects: 0 },
    ]);
    expect(report.verdict).toBe('unmeasured');
  });
});
