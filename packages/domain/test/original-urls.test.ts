import { describe, expect, it } from 'vitest';
import { OriginalUrls } from '../src/seo/original-urls';

const urls = new OriginalUrls();

describe('OriginalUrls', () => {
  it('drops .md from an essay file', () => {
    expect(
      urls.essay(
        'https://blog.example.com/essays/',
        'ai-and-the-image-of-god.md',
      ),
    ).toBe('https://blog.example.com/essays/ai-and-the-image-of-god');
  });

  it('maps a docs chapter key to its catalog file', () => {
    expect(
      urls.doc(
        'https://github.com/o/r/blob/main/docs/',
        ['paper.md', 'guides/install.md'],
        '02',
        'b/c',
      ),
    ).toBe('https://github.com/o/r/blob/main/docs/guides/install.md');
  });

  it('refuses a chapter without a key, or past the list', () => {
    expect(() => urls.doc('https://x/', ['a.md'], undefined, 'b/ch')).toThrow('b/ch');
    expect(() => urls.doc('https://x/', ['a.md'], '02', 'b/ch')).toThrow('b/ch');
    expect(() => urls.doc('https://x/', ['a.md'], '00', 'b/ch')).toThrow('b/ch');
  });
});
