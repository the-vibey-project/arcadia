import { describe, expect, it } from 'vitest';
import {
  AUDIO_SAMPLE_SECONDS,
  EvenSpreadExcerpts,
  RightsPolicy,
} from '../src/rights/rights-policy';
import { AccessPolicy } from '../src/access/access-policy';
import { isoDate, onOrAfter } from '../src/shared/iso-date';
import type {
  ExcerptStrategy,
  LessonWords,
} from '../src/rights/interfaces/rights-policy.interface';

const lessons: LessonWords[] = [
  { id: 'b/c1/l1', words: 1000 },
  { id: 'b/c1/l2', words: 40 },
  { id: 'b/c2/l1', words: 960 },
];
const today = isoDate('2027-01-15');

describe('isoDate', () => {
  it('accepts calendar dates and rejects anything else', () => {
    expect(isoDate('2026-12-09')).toBe('2026-12-09');
    expect(() => isoDate('2026-13-01')).toThrow(RangeError);
    expect(() => isoDate('12/09/2026')).toThrow(RangeError);
    expect(onOrAfter(isoDate('2026-12-09'), isoDate('2026-12-09'))).toBe(true);
  });
});

describe('RightsPolicy', () => {
  const policy = new RightsPolicy();

  it('caps excerpt text at 10% of the book, spread across lessons', () => {
    const decision = policy.decide({ text: 'excerpt', audio: 'none' }, lessons, today);
    expect(decision.text).toBe('excerpt');
    expect(decision.lessons.map((l) => l.textWords)).toEqual([66, 40, 66]);
    const used = decision.lessons.reduce((sum, l) => sum + l.textWords, 0);
    expect(used).toBeLessThanOrEqual(200);
    expect(decision.lessons.every((l) => l.audioSeconds === 0)).toBe(true);
  });

  it('publishes full text once the KDP Select term has ended', () => {
    const rights = { text: 'excerpt', audio: 'none', textFullFrom: isoDate('2027-01-15') } as const;
    expect(policy.decide(rights, lessons, today).text).toBe('full');
    expect(policy.decide(rights, lessons, isoDate('2027-01-14')).text).toBe('excerpt');
    expect(
      policy.decide({ text: 'full', audio: 'none' }, lessons, today).lessons[0]?.textWords,
    ).toBe(1000);
  });

  it('gives a retail-length audio sample on the first lesson only, and full audio after its date', () => {
    const sample = policy.decide({ text: 'full', audio: 'excerpt' }, lessons, today);
    expect(sample.lessons.map((l) => l.audioSeconds)).toEqual([AUDIO_SAMPLE_SECONDS, 0, 0]);

    const later = { text: 'full', audio: 'excerpt', audioFullFrom: isoDate('2027-01-01') } as const;
    expect(policy.decide(later, lessons, today).audio).toBe('full');
    expect(policy.decide(later, lessons, isoDate('2026-12-31')).audio).toBe('excerpt');
    expect(
      policy.decide({ text: 'full', audio: 'full' }, lessons, today).lessons[2]?.audioSeconds,
    ).toBe('full');
  });

  it("takes the site's own excerpt share and audio sample length", () => {
    const generous = new RightsPolicy(undefined, { excerptFraction: 0.2, audioSampleSeconds: 60 });
    const total = lessons.reduce((sum, l) => sum + l.words, 0);
    const text = generous.decide({ text: 'excerpt', audio: 'excerpt' }, lessons, today);
    const used = text.lessons.reduce((sum, l) => sum + l.textWords, 0);
    expect(used).toBeLessThanOrEqual(Math.floor(total * 0.2));
    expect(used).toBeGreaterThan(Math.floor(total * 0.1));
    expect(text.lessons.map((l) => l.audioSeconds)).toEqual([60, 0, 0]);
  });

  it('handles a book with no lessons', () => {
    expect(new EvenSpreadExcerpts().allocate([], 100)).toEqual([]);
    expect(policy.decide({ text: 'excerpt', audio: 'none' }, [], today).lessons).toEqual([]);
  });

  it.each<[string, ExcerptStrategy['allocate'], string]>([
    ['overspends', (ls) => ls.map(() => 100), 'the cap is 200'],
    ['returns the wrong length', () => [1], 'one allocation per lesson'],
    ['goes negative', (ls) => ls.map(() => -1), 'the cap is 200'],
    ['exceeds a lesson', (ls) => ls.map((_, i) => (i === 1 ? 41 : 0)), 'the cap is 200'],
  ])('rejects an excerpt strategy that %s', (_label, allocate, message) => {
    const rogue = new RightsPolicy({ allocate });
    expect(() => rogue.decide({ text: 'excerpt', audio: 'none' }, lessons, today)).toThrow(message);
  });
});

describe('AccessPolicy', () => {
  const access = new AccessPolicy();

  it('frees chapter 1 by default and honours book.yaml overrides', () => {
    expect(access.isFree({ chapterIndex: 0 })).toBe(true);
    expect(access.isFree({ chapterIndex: 3 })).toBe(false);
    expect(access.isFree({ chapterIndex: 3, freeOverride: true })).toBe(true);
    expect(access.isFree({ chapterIndex: 0, freeOverride: false })).toBe(false);
  });

  it('grants Pro through the last paid day only', () => {
    const monthly = { plan: 'pro_monthly', activeThrough: isoDate('2027-01-15') } as const;
    expect(access.hasPro(monthly, today)).toBe(true);
    expect(access.hasPro(monthly, isoDate('2027-01-16'))).toBe(false);
    expect(access.hasPro({ plan: 'pro_annual', activeThrough: null }, today)).toBe(false);
    expect(access.hasPro({ plan: 'lifetime', activeThrough: null }, today)).toBe(true);
    expect(access.hasPro({ plan: 'free', activeThrough: null }, today)).toBe(false);
    expect(access.hasPro(null, today)).toBe(false);
  });

  it('lets anyone read free lessons and only Pro read the rest', () => {
    const locked = { chapterIndex: 2 };
    expect(access.canRead({ chapterIndex: 0 }, null, today)).toBe(true);
    expect(access.canRead(locked, null, today)).toBe(false);
    expect(access.canRead(locked, { plan: 'lifetime', activeThrough: null }, today)).toBe(true);
  });
});
