// Writes what a reviewer reads in the import PR: manifest.json (structure, rights, audio,
// stats) and one Markdown file per lesson. Bodies live only in the lesson files, so a
// changed paragraph shows up as a one-file diff rather than a change to a huge JSON string.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Lesson } from '@arcadia/domain';
import type { BookManifest, ManifestWriterInterface } from '@arcadia/application';
import { confineToRoot } from '@arcadia/platform';
import { keepDateIfUnchanged } from './kept-date';

const pad = (n: number) => String(n + 1).padStart(2, '0');
const last = (id: string) => id.split('/').at(-1) as string;

export class FsManifestWriter implements ManifestWriterInterface {
  /** @param outRoot usually `content/generated`; nothing is written outside it. */
  constructor(private readonly outRoot: string) {}

  async write(manifest: BookManifest): Promise<void> {
    const bookDir = confineToRoot(manifest.bookSlug, this.outRoot);
    // A lesson that was renamed or merged away must not linger as a stale file.
    await rm(confineToRoot('lessons', bookDir), { recursive: true, force: true });

    const chapters = [];
    for (const chapter of manifest.chapters) {
      const lessons = [];
      for (const lesson of chapter.lessons) {
        const file = `lessons/${pad(chapter.index)}-${last(chapter.id)}/${pad(lesson.index)}-${last(lesson.id)}.md`;
        const path = confineToRoot(file, bookDir);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, FsManifestWriter.#lessonFile(lesson, chapter.title));
        const { id, index, title, words, minutes } = lesson;
        lessons.push({ id, index, title, words, minutes, file });
      }
      chapters.push({ ...chapter, lessons });
    }
    const path = confineToRoot('manifest.json', bookDir);
    const dated = await keepDateIfUnchanged(path, { ...manifest, chapters });
    await writeFile(path, `${JSON.stringify(dated, null, 2)}\n`);
  }

  static #lessonFile(lesson: Lesson, chapterTitle: string): string {
    const front = [
      '---',
      `id: ${lesson.id}`,
      `title: ${JSON.stringify(lesson.title)}`,
      `chapter: ${JSON.stringify(chapterTitle)}`,
      `words: ${String(lesson.words)}`,
      `minutes: ${String(lesson.minutes)}`,
      '---',
    ].join('\n');
    return `${front}\n\n# ${lesson.title}\n\n${lesson.body}\n`;
  }
}
