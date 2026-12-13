// Re-checks the KDP Select cap from what was actually generated: for every excerpt-only
// book, the words in the lesson files on disk (not the manifest's own claim) stay within
// 10% of the full text. A hand-edited lesson that grows past the cap fails here.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXCERPT_FRACTION, SegmentationPolicy } from '@arcadia/domain';

const generated = fileURLToPath(new URL('../content/generated', import.meta.url));
const books = readdirSync(generated).filter((b) => existsSync(join(generated, b, 'manifest.json')));

interface Manifest {
  rights: { text: 'excerpt' | 'full' };
  stats: { totalWords: number; publishedWords: number };
  chapters: { lessons: { file: string; words: number }[] }[];
}

/** Body words only: drop the front matter and the heading the writer adds. */
const bodyWords = (file: string) =>
  SegmentationPolicy.countWords(
    readFileSync(file, 'utf8').replace(/^---\n[\s\S]*?\n---\n\n# .*\n/, ''),
  );

describe.runIf(books.length > 0)('content/generated', () => {
  it.each(books)('%s stays within its text rights', (book) => {
    const manifest = JSON.parse(
      readFileSync(join(generated, book, 'manifest.json'), 'utf8'),
    ) as Manifest;
    const lessons = manifest.chapters.flatMap((c) => c.lessons);
    const onDisk = lessons.reduce((sum, l) => sum + bodyWords(join(generated, book, l.file)), 0);
    if (manifest.rights.text === 'excerpt') {
      // The cutter's closing ellipsis counts as a word on disk, one per lesson.
      expect(onDisk - lessons.length).toBeLessThanOrEqual(
        Math.floor(manifest.stats.totalWords * EXCERPT_FRACTION),
      );
    }
    expect(onDisk).toBeGreaterThan(0);
  });
});
