// Writes content/generated/<book>/media.json. Size and SHA-256 make a changed recording show
// up in review as a changed line, and let a later upload check it sends the same bytes.
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import type { EncodedSample, MediaIndexFile, MediaIndexStoreInterface } from '@arcadia/application';
import { confineToRoot } from '@arcadia/platform';

export class FsMediaIndex implements MediaIndexStoreInterface {
  constructor(private readonly generatedRoot: string) {}

  async write(bookSlug: string, samples: readonly EncodedSample[]): Promise<MediaIndexFile> {
    const items = [];
    for (const s of samples) {
      const bytes = (await stat(s.path)).size;
      const sha256 = createHash('sha256')
        .update(await readFile(s.path))
        .digest('hex');
      const { lessonId, chapterIndex, key, seconds } = s;
      items.push({
        lessonId,
        chapterIndex,
        ...(s.free ? { free: true } : {}),
        key,
        seconds,
        bytes,
        sha256,
      });
    }
    const file: MediaIndexFile = { contract: 'arcadia.media-index/v1', bookSlug, items };
    const dir = confineToRoot(bookSlug, this.generatedRoot);
    await mkdir(dir, { recursive: true });
    await writeFile(confineToRoot('media.json', dir), `${JSON.stringify(file, null, 2)}\n`);
    return file;
  }
}
