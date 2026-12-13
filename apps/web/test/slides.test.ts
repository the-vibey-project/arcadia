import { describe, expect, it } from 'vitest';
import { MAX_SLIDE_POINTS, slidesFor } from '../scripts/slides';

const para = (n: number) => `Point ${String(n)} opens here. More follows.`;

describe('slidesFor', () => {
  it('holds up to four points on a slide, and no more', () => {
    expect(MAX_SLIDE_POINTS).toBe(4);
    const body = `## Five\n\n${[1, 2, 3, 4, 5].map(para).join('\n\n')}\n\n## Three\n\n${[1, 2, 3].map(para).join('\n\n')}`;
    const [, five, three] = slidesFor('Lesson', `Intro sentence. Rest.\n\n${body}`);
    expect(five).toEqual({
      title: 'Five',
      points: [
        'Point 1 opens here.',
        'Point 2 opens here.',
        'Point 3 opens here.',
        'Point 4 opens here.',
      ],
    });
    expect(three?.points).toHaveLength(3);
  });

  it('skips code, tables and figures, and keeps whole sentences', () => {
    const [slide] = slidesFor(
      'Title',
      '```js\ncode()\n```\n\n| a | b |\n\n![x](y.svg)\n\nDr. Smith arrived. Then left.\n\n**In plain words.** It works.',
    );
    expect(slide).toEqual({ title: 'Title', points: ['Dr. Smith arrived.', 'It works.'] });
  });
});
