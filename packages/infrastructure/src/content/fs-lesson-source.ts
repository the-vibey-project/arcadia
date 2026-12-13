// Reads a generated book's lessons in reading order (chapter index, then lesson index), each
// with the body the build publishes, for arcadia enrich and arcadia review.
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { LessonSourceInterface, LessonText } from '@arcadia/application';
import { confineToRoot } from '@arcadia/platform';
import { bodyOf } from './lesson-body';

const Manifest = z.object({
  chapters: z.array(
    z.object({
      index: z.number().int().nonnegative(),
      title: z.string().optional(),
      lessons: z.array(
        z.object({
          id: z.string().min(1),
          index: z.number().int().nonnegative(),
          title: z.string(),
          file: z.string().min(1),
        }),
      ),
    }),
  ),
});

const byIndex = (a: { index: number }, b: { index: number }) => a.index - b.index;

export class FsLessonSource implements LessonSourceInterface {
  constructor(private readonly generatedRoot: string) {}

  async lessons(bookSlug: string): Promise<LessonText[]> {
    const dir = confineToRoot(bookSlug, this.generatedRoot);
    const manifest = Manifest.parse(
      JSON.parse(await readFile(confineToRoot('manifest.json', dir), 'utf8')),
    );
    const out: LessonText[] = [];
    for (const chapter of [...manifest.chapters].sort(byIndex)) {
      for (const lesson of [...chapter.lessons].sort(byIndex)) {
        const text = await readFile(confineToRoot(lesson.file, dir), 'utf8');
        out.push({
          lessonId: lesson.id,
          title: lesson.title,
          body: bodyOf(text),
          ...(chapter.title === undefined ? {} : { chapter: chapter.title }),
        });
      }
    }
    return out;
  }
}
