import { describe, expect, it } from 'vitest';
import { isoDate, type GuideSessionSource } from '@arcadia/domain';
import { ImportStudyGuide } from '../src/import-study-guide';
import type { GroupGuide } from '../src/interfaces/study-guide-ports.interface';

const session: GuideSessionSource = {
  title: 'What You Are Working With',
  chapters: 'Chapters 1-2',
  overview: 'Overview.',
  questions: ['Why?'],
  thisWeek: 'Write it down.',
  goDeeper: 'A paper.',
};
const chapters = [
  { id: 'b/one', index: 1 },
  { id: 'b/two', index: 2 },
];

const run = async (sources: GuideSessionSource[], textFullFrom?: string) => {
  const written: GroupGuide[] = [];
  const result = await new ImportStudyGuide(
    { read: () => Promise.resolve(sources) },
    {
      write: (guide) => {
        written.push(guide);
        return Promise.resolve();
      },
    },
    { today: () => isoDate('2026-12-09') },
  ).run({
    bookSlug: 'b',
    guidePath: '/guide.md',
    chapters,
    rights: {
      text: 'excerpt',
      audio: 'none',
      ...(textFullFrom ? { textFullFrom: isoDate(textFullFrom) } : {}),
    },
  });
  return { result, guide: written[0] };
};

describe('ImportStudyGuide', () => {
  it('writes structure only while the text is excerpt-only', async () => {
    const { result, guide } = await run([session]);
    expect(result).toEqual({ sessions: 1, textIncluded: false, unresolved: [] });
    expect(guide).toMatchObject({
      contract: 'arcadia.group-guide/v1',
      bookSlug: 'b',
      generatedOn: '2026-12-09',
      textIncluded: false,
    });
    expect(guide?.sessions[0]).toMatchObject({ number: 1, prepare: ['b/one', 'b/two'] });
    expect(guide?.sessions[0]?.text).toBeUndefined();
  });

  it('includes the guide text once the text rights have turned full', async () => {
    const { result, guide } = await run([session], '2026-12-01');
    expect(result.textIncluded).toBe(true);
    expect(guide?.sessions[0]?.text?.questions).toEqual(['Why?']);
  });

  it('fails loudly when the file has no sessions', async () => {
    await expect(run([])).rejects.toThrow(/no "Session N: title" headings/);
  });
});
