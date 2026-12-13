import { describe, expect, it } from 'vitest';
import { ExcerptCutter } from '../src/rights/excerpt-cutter';

const cutter = new ExcerptCutter();

describe('ExcerptCutter', () => {
  it('returns text within budget unchanged', () => {
    expect(cutter.cut('one two three', 3)).toBe('one two three');
  });

  it('cuts on a word boundary and marks the cut', () => {
    expect(cutter.cut('one two\n\nthree four five', 3)).toBe('one two\n\nthree …');
  });

  it('keeps a code block it passes whole; code is not counted as prose', () => {
    const md = ['intro words', '```ts', 'const a = 1;', '```', 'after the code here', '~~~', 'x'];
    expect(cutter.cut(md.join('\n'), 4)).toBe(
      ['intro words', '```ts', 'const a = 1;', '```', 'after the …'].join('\n'),
    );
  });

  it('stops before an unclosed fence when the budget runs out first', () => {
    expect(cutter.cut('x y z\n```\nunclosed', 2)).toBe('x y …');
  });

  it('yields only the marker for a zero budget', () => {
    expect(cutter.cut('x\n```\ncode', 0)).toBe(' …');
  });
});
