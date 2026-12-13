// Writes content/sources/<book>/practice.yaml for arcadia enrich and arcadia review. The file is
// reviewed like code and the author edits it by hand, so a write splices only the touched entry's
// text (practice-yaml-splice): comments, key order and hand formatting elsewhere keep their bytes.
// A v1 file becomes v2 on its first write (every v1 entry is already a valid v2 entry).
// Every write is validated against the loader's schema first and lands atomically.
import { readFile } from 'node:fs/promises';
import { Document, isScalar, parseDocument } from 'yaml';
import type { LessonPractice } from '@arcadia/domain';
import type { PracticeStoreInterface } from '@arcadia/application';
import { confineToRoot } from '@arcadia/platform';
import { PracticeFileSchema, PracticeLoader } from './practice-loader';
import { AS_WRITTEN } from './as-written-formatter';
import { writeFileAtomic } from './atomic-write';
import { withContract, withLesson, withoutLesson } from './practice-yaml-splice';
import type { TextFormatterInterface } from './interfaces/text-formatter.interface';

const HEADER = [
  ' Practice for this book. Drafts come from `npm run arcadia -- enrich <book>` with',
  ' reviewed: false; approve them with `npm run arcadia -- review <book>` or by hand.',
  ' Only reviewed entries are published.',
].join('\n');

const body = (entry: LessonPractice) => ({
  reviewed: entry.reviewed,
  summary: entry.summary,
  checks: entry.checks,
  cards: entry.cards,
  exam: entry.exam,
});

export class YamlPracticeStore implements PracticeStoreInterface {
  readonly #loader: PracticeLoader;
  /** One write at a time per file: each read-change-write waits for the one before. */
  readonly #queue = new Map<string, Promise<void>>();

  constructor(
    private readonly sourcesRoot: string,
    private readonly formatter: TextFormatterInterface = AS_WRITTEN,
  ) {
    this.#loader = new PracticeLoader(sourcesRoot);
  }

  load(bookSlug: string): Promise<LessonPractice[]> {
    return this.#loader.load(bookSlug);
  }

  addDrafts(bookSlug: string, drafts: LessonPractice[]): Promise<void> {
    return this.#edit(bookSlug, (text) =>
      drafts.reduce((next, draft) => withLesson(next, draft.lessonId, body(draft)), text),
    );
  }

  replace(bookSlug: string, entry: LessonPractice): Promise<void> {
    return this.#edit(bookSlug, (text) => withLesson(text, entry.lessonId, body(entry)));
  }

  drop(bookSlug: string, lessonId: string): Promise<void> {
    return this.#edit(bookSlug, (text) => withoutLesson(text, lessonId));
  }

  /**
   * Flips only the flag's own characters in the file, so an approval leaves every other byte
   * (comments, folded text, flow lists) exactly as the author wrote it.
   */
  setReviewed(bookSlug: string, lessonId: string, reviewed: boolean): Promise<void> {
    const path = this.#path(bookSlug);
    return this.#queued(path, async () => {
      const text = await readFile(path, 'utf8');
      const node = parseDocument(text).getIn(['lessons', lessonId, 'reviewed'], true);
      if (!isScalar(node) || !node.range) throw new Error(`no practice for ${lessonId}`);
      const [start, end] = node.range;
      const next = `${text.slice(0, start)}${String(reviewed)}${text.slice(end)}`;
      PracticeFileSchema.parse(parseDocument(next).toJS());
      await writeFileAtomic(path, next);
    });
  }

  #path(bookSlug: string): string {
    return confineToRoot(`${bookSlug}/practice.yaml`, this.sourcesRoot);
  }

  #edit(bookSlug: string, change: (text: string) => string): Promise<void> {
    const path = this.#path(bookSlug);
    return this.#queued(path, () => this.#write(path, change));
  }

  #queued(path: string, work: () => Promise<void>): Promise<void> {
    const before = this.#queue.get(path) ?? Promise.resolve();
    const next = before.catch(() => undefined).then(work);
    this.#queue.set(path, next);
    return next;
  }

  async #write(path: string, change: (text: string) => string): Promise<void> {
    const spliced = change(withContract(await this.#read(path), 'arcadia.practice/v2'));
    const next = await this.formatter.format(spliced, path);
    PracticeFileSchema.parse(parseDocument(next).toJS());
    await writeFileAtomic(path, next);
  }

  async #read(path: string): Promise<string> {
    try {
      return await readFile(path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const doc = new Document({ contract: 'arcadia.practice/v2', lessons: {} });
      doc.commentBefore = HEADER;
      return doc.toString();
    }
  }
}
