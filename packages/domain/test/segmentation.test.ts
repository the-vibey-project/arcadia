import { describe, expect, it } from 'vitest';
import { SegmentationPolicy } from '../src/content/segmentation-policy';
import { Slugger } from '../src/content/slugger';
import type { Section } from '../src/content/interfaces/segmentation.interface';

const words = (n: number, word = 'grace') => Array.from({ length: n }, () => word).join(' ');
const section = (depth: number, heading: string, body = ''): Section => ({ depth, heading, body });
const policy = new SegmentationPolicy({ minWords: 10, maxWords: 50, wordsPerMinute: 10 });

describe('Slugger', () => {
  it('makes ASCII slugs and falls back when nothing is left', () => {
    expect(Slugger.slugify('Ch. 3 — Grace & Sensory Overload: Café!')).toBe(
      'ch-3-grace-sensory-overload-cafe',
    );
    expect(Slugger.slugify('???')).toBe('section');
    expect(Slugger.slugify('', 'intro')).toBe('intro');
    expect(Slugger.slugify(`${'a'.repeat(59)} b`)).toBe('a'.repeat(59));
  });

  it('keeps slugs unique within one scope', () => {
    const slugs = new Slugger();
    expect([slugs.unique('Review'), slugs.unique('review'), slugs.unique('Review!')]).toEqual([
      'review',
      'review-2',
      'review-3',
    ]);
  });
});

describe('SegmentationPolicy', () => {
  it('builds chapters of lessons with stable, readable IDs', () => {
    const chapters = policy.segment({
      bookSlug: 'Sample Book',
      sections: [
        section(1, 'Chapter 1: Made in His Image', words(12)),
        section(2, 'Sensory Worlds', words(20)),
        section(1, 'Chapter 2: Grace', words(15)),
      ],
    });
    expect(chapters.map((c) => [c.id, c.index, c.title])).toEqual([
      ['sample-book/chapter-1-made-in-his-image', 0, 'Chapter 1: Made in His Image'],
      ['sample-book/chapter-2-grace', 1, 'Chapter 2: Grace'],
    ]);
    expect(chapters[0]?.lessons.map((l) => [l.id, l.index, l.words, l.minutes])).toEqual([
      ['sample-book/chapter-1-made-in-his-image/chapter-1-made-in-his-image', 0, 12, 2],
      ['sample-book/chapter-1-made-in-his-image/sensory-worlds', 1, 20, 2],
    ]);
  });

  it("keeps the chapter heading's source key, and only when the reader set one", () => {
    const chapters = policy.segment({
      bookSlug: 'b',
      sections: [
        { depth: 1, heading: 'Intro', body: words(5), sourceKey: '00' },
        { depth: 2, heading: 'Later', body: words(5), sourceKey: '00' },
        section(1, 'Untagged', words(5)),
      ],
    });
    expect(chapters[0]?.sourceKey).toBe('00');
    expect(chapters[1]).not.toHaveProperty('sourceKey');
  });

  it('gives an empty chapter intro the next section title, and folds deeper headings in', () => {
    const [chapter] = policy.segment({
      bookSlug: 'b',
      sections: [
        section(1, 'Part One'),
        section(2, 'Opening', words(12)),
        section(3, 'A Detail', words(3)),
        section(7, 'Too Deep', 'x'),
      ],
    });
    expect(chapter?.lessons).toHaveLength(1);
    expect(chapter?.lessons[0]?.title).toBe('Opening');
    expect(chapter?.lessons[0]?.body).toContain('### A Detail');
    expect(chapter?.lessons[0]?.body).toContain('###### Too Deep');
  });

  it('merges short lessons forward and folds a short tail back', () => {
    const [chapter] = policy.segment({
      bookSlug: 'b',
      sections: [
        section(1, 'Ch', words(4)),
        section(2, 'Short Two', words(8)),
        section(2, 'Long', words(12)),
        section(2, 'Tiny Tail', words(2)),
      ],
    });
    expect(chapter?.lessons.map((l) => [l.title, l.words])).toEqual([
      // 4 + "## Short Two" (3) + 8, and 12 + "## Tiny Tail" (3) + 2: headings are read too.
      ['Ch', 15],
      ['Long', 17],
    ]);
    expect(chapter?.lessons[1]?.body).toContain('## Tiny Tail');
  });

  it('keeps a single short lesson and starts a chapter even without a top heading', () => {
    const chapters = policy.segment({ bookSlug: 'b', sections: [section(2, 'Preface', 'hi')] });
    expect(chapters[0]?.title).toBe('Preface');
    expect(chapters[0]?.lessons.map((l) => l.words)).toEqual([1]);
  });

  it('splits long lessons at paragraph breaks and never inside a code fence', () => {
    const fence = ['```ts', words(30, 'code'), '', words(30, 'code'), '```'].join('\n');
    const body = [words(30), '', '', words(30), fence, '', words(60), ''].join('\n');
    const [chapter] = policy.segment({ bookSlug: 'b', sections: [section(1, 'Long Read', body)] });
    expect(chapter?.lessons.map((l) => [l.title, l.words])).toEqual([
      ['Long Read', 30],
      ['Long Read (part 2)', 30],
      ['Long Read (part 3)', 60],
    ]);
    expect(chapter?.lessons[1]?.body).toContain('```ts');
    expect(chapter?.lessons[1]?.body.split('```').length).toBe(3);
  });

  it('splits a body that does not end with a blank line', () => {
    const [chapter] = policy.segment({
      bookSlug: 'b',
      sections: [section(1, 'Two Halves', [words(30), '', words(30)].join('\n'))],
    });
    expect(chapter?.lessons.map((l) => l.words)).toEqual([30, 30]);
  });

  it('counts prose words only', () => {
    expect(SegmentationPolicy.countWords('one two\n```\nconst x = 1;\n```\nthree')).toBe(3);
  });

  it('uses sensible defaults and validates options', () => {
    const [chapter] = new SegmentationPolicy().segment({
      bookSlug: '',
      sections: [section(1, '', words(400))],
    });
    expect(chapter?.id).toBe('book/chapter-1');
    expect(chapter?.lessons[0]?.id).toBe('book/chapter-1/lesson-1');
    expect(chapter?.lessons[0]?.minutes).toBe(2);
    expect(() => new SegmentationPolicy({ minWords: 10, maxWords: 5 })).toThrow(RangeError);
  });
});
