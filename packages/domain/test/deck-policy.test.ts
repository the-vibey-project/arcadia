import { describe, expect, it } from 'vitest';
import { DeckPolicy, MAX_POINT_WORDS, WORDS_PER_SLIDE, lessonSections } from '../src';

const policy = new DeckPolicy();
const slide = (section: string, points = 3, title = 'A title') => ({
  title,
  section,
  points: Array.from({ length: points }, (_, i) => `Point ${String(i + 1)}.`),
});
const body = 'Opening words.\n\n## First part\n\nMore.\n\n## Second part\n\nEven more.';

describe('lessonSections', () => {
  it('names the opening (when it has words) and each ## heading', () => {
    expect(lessonSections(body)).toEqual(['', 'First part', 'Second part']);
    expect(lessonSections('## Only\n\nText.')).toEqual(['Only']);
    expect(lessonSections('```\ncode\n```\n\n## Only\n\nText.')).toEqual(['Only']);
  });
});

describe('DeckPolicy', () => {
  it('accepts a deck that covers every section with three or four points a slide', () => {
    expect(
      policy.problems([slide(''), slide('First part', 4), slide('Second part')], body),
    ).toEqual([]);
  });

  it('names each section with no slide, and a slide for a section the lesson lacks', () => {
    expect(policy.problems([slide(''), slide('Third part')], body)).toEqual([
      'slide 2: no section "Third part" in the lesson',
      'no slide covers the section "First part"',
      'no slide covers the section "Second part"',
    ]);
  });

  it('holds every slide to three or four short points and a title', () => {
    const long = Array.from({ length: MAX_POINT_WORDS + 1 }, () => 'word').join(' ');
    const found = policy.problems(
      [
        slide('', 2),
        slide('First part', 5),
        { title: ' ', section: 'Second part', points: ['One.', '', long] },
        slide('Second part', 3, 'x'.repeat(81)),
      ],
      body,
    );
    expect(found).toEqual([
      'slide 1: needs 3 or 4 points',
      'slide 2: needs 3 or 4 points',
      'slide 3: title is empty',
      'slide 3, point 2: empty',
      `slide 3, point 3: more than ${String(MAX_POINT_WORDS)} words`,
      'slide 4: title is longer than 80 characters',
    ]);
  });

  it('asks a long lesson for more slides, and an empty deck for any', () => {
    const essay = Array.from({ length: WORDS_PER_SLIDE * 2 + 1 }, () => 'word').join(' ');
    expect(policy.problems([slide('')], essay)).toEqual([
      'a lesson this long needs at least 3 slides',
    ]);
    expect(policy.problems([], 'Short.')).toContain('needs at least 1 slide');
  });
});
