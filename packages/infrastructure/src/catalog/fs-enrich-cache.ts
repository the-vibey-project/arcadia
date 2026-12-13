// content/sources/<book>/enrich-cache.json (practice) or slides-cache.json (decks): the last
// draft the model wrote for each lesson,
// keyed by a hash of the lesson text, model and prompt. A re-run of arcadia enrich reuses a
// matching draft instead of paying for it again. Committed with the book (the repository is
// private); keys are sorted so the file diffs cleanly.
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { EnrichCacheInterface, PracticeDraft } from '@arcadia/application';
import type { ZodType } from 'zod';
import { confineToRoot } from '@arcadia/platform';
import { PracticeDraftSchema } from './practice-loader';
import { writeFileAtomic } from './atomic-write';

interface CacheFile<D> {
  contract: 'arcadia.enrich-cache/v1';
  entries: Record<string, { key: string; draft: D }>;
}

export class FsEnrichCache<D = PracticeDraft> implements EnrichCacheInterface<D> {
  readonly #file: ZodType<CacheFile<D>>;

  constructor(
    private readonly sourcesRoot: string,
    private readonly fileName = 'enrich-cache.json',
    private readonly draftSchema: ZodType<D> = PracticeDraftSchema as unknown as ZodType<D>,
  ) {
    this.#file = z.strictObject({
      contract: z.literal('arcadia.enrich-cache/v1'),
      entries: z.record(z.string(), z.strictObject({ key: z.string(), draft: draftSchema })),
    });
  }

  async get(bookSlug: string, lessonId: string, key: string): Promise<D | null> {
    const hit = (await this.#read(bookSlug)).entries[lessonId];
    return hit?.key === key ? hit.draft : null;
  }

  async put(bookSlug: string, lessonId: string, key: string, draft: D): Promise<void> {
    const file = await this.#read(bookSlug);
    file.entries[lessonId] = { key, draft: this.draftSchema.parse(draft) };
    const entries = Object.fromEntries(
      Object.entries(file.entries).sort(([a], [b]) => a.localeCompare(b)),
    );
    await writeFileAtomic(
      this.#path(bookSlug),
      `${JSON.stringify({ ...file, entries }, null, 2)}\n`,
    );
  }

  async forget(bookSlug: string, lessonId: string): Promise<void> {
    const file = await this.#read(bookSlug);
    if (!(lessonId in file.entries)) return;
    const entries = Object.fromEntries(
      Object.entries(file.entries).filter(([id]) => id !== lessonId),
    );
    await writeFileAtomic(
      this.#path(bookSlug),
      `${JSON.stringify({ ...file, entries }, null, 2)}\n`,
    );
  }

  #path(bookSlug: string): string {
    return confineToRoot(`${bookSlug}/${this.fileName}`, this.sourcesRoot);
  }

  async #read(bookSlug: string): Promise<CacheFile<D>> {
    try {
      return this.#file.parse(JSON.parse(await readFile(this.#path(bookSlug), 'utf8')));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      return { contract: 'arcadia.enrich-cache/v1', entries: {} };
    }
  }
}
