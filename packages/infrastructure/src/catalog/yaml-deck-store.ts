// content/sources/<book>/slides.yaml: each lesson's drafted slide deck (arcadia slides),
// reviewed like code. Only a reviewed deck replaces the slides the build makes on its own.
// Writes splice the touched entry's text (practice-yaml-splice) and are validated, formatted
// and atomic, like practice.yaml; approval flips only the flag's own characters.
import { readFile } from 'node:fs/promises';
import { Document, isScalar, parseDocument } from 'yaml';
import { z } from 'zod';
import type { LessonDeck } from '@arcadia/domain';
import type { DeckStoreInterface } from '@arcadia/application';
import { confineToRoot } from '@arcadia/platform';
import { AS_WRITTEN } from './as-written-formatter';
import { writeFileAtomic } from './atomic-write';
import { withContract, withLesson } from './practice-yaml-splice';
import type { TextFormatterInterface } from './interfaces/text-formatter.interface';

const CONTRACT = 'arcadia.slides/v1';
const HEADER = [
  ' Slide decks for this book. Drafts come from `npm run arcadia -- slides <book>` with',
  ' reviewed: false. Only reviewed decks are published; the rest use the built slides.',
].join('\n');

export const DeckSlideSchema = z.strictObject({
  title: z.string(),
  points: z.array(z.string()),
  section: z.string(),
});
export const DeckDraftSchema = z.strictObject({ slides: z.array(DeckSlideSchema) });
export const DeckFileSchema = z.strictObject({
  contract: z.literal(CONTRACT),
  lessons: z.record(
    z.string(),
    z.strictObject({ reviewed: z.boolean(), slides: z.array(DeckSlideSchema) }),
  ),
});

export class YamlDeckStore implements DeckStoreInterface {
  readonly #queue = new Map<string, Promise<void>>();

  constructor(
    private readonly sourcesRoot: string,
    private readonly formatter: TextFormatterInterface = AS_WRITTEN,
  ) {}

  async load(bookSlug: string): Promise<LessonDeck[]> {
    const text = await this.#read(this.#path(bookSlug));
    if (text === null) return [];
    const file = DeckFileSchema.parse(parseDocument(text).toJS());
    return Object.entries(file.lessons).map(([lessonId, deck]) => ({ lessonId, ...deck }));
  }

  addDrafts(bookSlug: string, decks: LessonDeck[]): Promise<void> {
    const path = this.#path(bookSlug);
    return this.#queued(path, async () => {
      const start = (await this.#read(path)) ?? this.#empty();
      const spliced = decks.reduce(
        (text, { lessonId, reviewed, slides }) => withLesson(text, lessonId, { reviewed, slides }),
        withContract(start, CONTRACT),
      );
      const next = await this.formatter.format(spliced, path);
      DeckFileSchema.parse(parseDocument(next).toJS());
      await writeFileAtomic(path, next);
    });
  }

  setReviewed(bookSlug: string, lessonId: string, reviewed: boolean): Promise<void> {
    const path = this.#path(bookSlug);
    return this.#queued(path, async () => {
      const text = (await this.#read(path)) ?? '';
      const node = parseDocument(text).getIn(['lessons', lessonId, 'reviewed'], true);
      if (!isScalar(node) || !node.range) throw new Error(`no slide deck for ${lessonId}`);
      const [start, end] = node.range;
      await writeFileAtomic(path, `${text.slice(0, start)}${String(reviewed)}${text.slice(end)}`);
    });
  }

  #path(bookSlug: string): string {
    return confineToRoot(`${bookSlug}/slides.yaml`, this.sourcesRoot);
  }

  #empty(): string {
    const doc = new Document({ contract: CONTRACT, lessons: {} });
    doc.commentBefore = HEADER;
    return doc.toString();
  }

  async #read(path: string): Promise<string | null> {
    try {
      return await readFile(path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      return null;
    }
  }

  #queued(path: string, work: () => Promise<void>): Promise<void> {
    const before = this.#queue.get(path) ?? Promise.resolve();
    const next = before.catch(() => undefined).then(work);
    this.#queue.set(path, next);
    return next;
  }
}
