// Each essay lesson finds the staged file it came from by its front-matter title, so its
// canonical URL credits the portfolio (SEO spec, decision 1). A title that matches no file, or
// two, stops the build: an essay must never quietly claim itself.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { essayTitles, matchEssays } from '../scripts/essay-originals';

describe('matchEssays', () => {
  const files = [
    {
      name: 'ai-and-the-image-of-god.md',
      title: 'AI and the Image of God: Why Machines Can Never',
    },
    {
      name: 'anxiety-and-trust.md',
      title: "Anxiety and Trust: When Your Nervous System Won't Listen",
    },
  ];

  it('maps each lesson to its file by title', () => {
    const found = matchEssays(
      [{ id: 'f/a/anxiety', title: "Anxiety and Trust: When Your Nervous System Won't Listen" }],
      files,
    );
    expect(found.get('f/a/anxiety')).toBe('anxiety-and-trust.md');
  });

  it('names a lesson whose title matches no file', () => {
    expect(() => matchEssays([{ id: 'f/a/x', title: 'Retitled essay' }], files)).toThrow(
      /f\/a\/x.*Retitled essay/,
    );
  });

  it('names a title two files share', () => {
    expect(() =>
      matchEssays(
        [{ id: 'f/a/x', title: 'Same' }],
        [
          { name: 'one.md', title: 'Same' },
          { name: 'two.md', title: 'Same' },
        ],
      ),
    ).toThrow(/Same.*one\.md.*two\.md/);
  });
});

describe('essayTitles', () => {
  it('reads each staged file’s front-matter title', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'essays-'));
    writeFileSync(join(dir, 'a.md'), '---\ntitle: "A: the first"\ntags: [x]\n---\n\nBody.\n');
    writeFileSync(join(dir, 'b.md'), '# No front matter\n');
    writeFileSync(join(dir, 'notes.txt'), 'ignored');
    expect(await essayTitles(dir)).toEqual([{ name: 'a.md', title: 'A: the first' }]);
  });
});
