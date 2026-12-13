import { describe, expect, it } from 'vitest';
import { ThemedCollection } from '../src/content/themed-collection';
import { SegmentationPolicy } from '../src/content/segmentation-policy';

const essay = (title: string, tags: string[], body = `Text of ${title}.`) => ({
  title,
  tags,
  body,
});

describe('ThemedCollection', () => {
  const themes = [
    { title: 'Autism & Faith', tags: ['autism', 'neurodiversity'] },
    { title: 'Code & Craft', tags: ['software-development', 'ai'] },
    { title: 'Empty Theme', tags: ['nothing-has-this'] },
    { title: 'More Essays' },
  ];

  it('files each essay under the first theme its own tag order claims, titles in order', () => {
    const sections = new ThemedCollection(themes).arrange([
      essay('Zebra Minds', ['autism']),
      essay('AI and the Image of God', ['ai', 'theology']),
      essay('Coffee', ['culture']),
      // Its first tag is unclaimed, so its second decides.
      essay('apples and Sensory Load', ['physics', 'neurodiversity']),
      essay('Essay 10', ['software-development']),
      essay('Essay 9', ['software-development']),
    ]);
    expect(sections.map((s) => [s.depth, s.heading])).toEqual([
      [1, 'Autism & Faith'],
      [2, 'apples and Sensory Load'],
      [2, 'Zebra Minds'],
      [1, 'Code & Craft'],
      [2, 'AI and the Image of God'],
      [2, 'Essay 9'],
      [2, 'Essay 10'],
      [1, 'More Essays'],
      [2, 'Coffee'],
    ]);
  });

  it('keeps an essay whole as one lesson, with its own headings inside', () => {
    const body = '  Opening.\n\n## A Section\n\nMore text.  ';
    const document = {
      bookSlug: 'essays',
      sections: new ThemedCollection(themes).arrange([essay('One', ['autism'], body)]),
    };
    const [chapter] = new SegmentationPolicy({ minWords: 1, maxWords: 3000 }).segment(document);
    expect(chapter?.title).toBe('Autism & Faith');
    expect(chapter?.lessons.map((l) => [l.title, l.body])).toEqual([
      ['One', 'Opening.\n\n## A Section\n\nMore text.'],
    ]);
  });

  it('fails loudly when no theme claims an essay and none catches the rest', () => {
    const strict = new ThemedCollection([{ title: 'Only', tags: ['a'] }]);
    expect(() => strict.arrange([essay('Lost', ['b']), essay('Also Lost', [])])).toThrow(
      'no theme claims: Lost; Also Lost',
    );
  });

  it('rejects an empty theme list and more than one catch-all', () => {
    expect(() => new ThemedCollection([])).toThrow('at least one theme');
    expect(() => new ThemedCollection([{ title: 'A' }, { title: 'B', tags: [] }])).toThrow(
      'only one theme',
    );
  });
});
