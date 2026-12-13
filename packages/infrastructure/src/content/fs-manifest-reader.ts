// Reads back the parts of a generated manifest that later steps (audio samples, the site
// build) need, validated, so a hand-edited manifest fails loudly instead of half-working.
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { confineToRoot } from '@arcadia/platform';

const ManifestFile = z.object({
  contract: z.literal('arcadia.content-manifest/v1'),
  bookSlug: z.string().min(1),
  chapters: z.array(
    z.object({
      id: z.string(),
      index: z.number().int().nonnegative(),
      // minutes: reading time, which the course hours check sums (0 in older fixtures).
      lessons: z.array(
        z.object({ id: z.string().min(1), minutes: z.number().nonnegative().default(0) }),
      ),
    }),
  ),
  /** Absent in manifests written before it existed: the first chapter is free. */
  access: z.object({ free: z.enum(['first-chapter', 'all']) }).optional(),
  audio: z.array(
    z.object({
      chapterId: z.string(),
      track: z.string().min(1),
      durationSeconds: z.number().nonnegative(),
      publishSeconds: z.union([z.number().nonnegative(), z.literal('full')]),
      clips: z.array(
        z.object({
          lessonId: z.string().min(1),
          start: z.number().nonnegative(),
          seconds: z.number().positive(),
        }),
      ),
    }),
  ),
});

export type ManifestSummary = z.infer<typeof ManifestFile>;

export interface ManifestReaderInterface {
  read(bookSlug: string): Promise<ManifestSummary>;
}

export class FsManifestReader implements ManifestReaderInterface {
  constructor(private readonly generatedRoot: string) {}

  async read(bookSlug: string): Promise<ManifestSummary> {
    const path = confineToRoot(`${bookSlug}/manifest.json`, this.generatedRoot);
    return ManifestFile.parse(JSON.parse(await readFile(path, 'utf8')));
  }
}
