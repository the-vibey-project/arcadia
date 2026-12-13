// The audio files themselves never enter git (they are hundreds of megabytes and go to the
// private R2 bucket). This committed index of names and lengths stands in for them, so CI
// can align audio to lessons without access to the drive the files live on.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import type { AudioTrack } from '@arcadia/domain';
import type { AudioIndexInterface } from '@arcadia/application';
import { confineToRoot } from '@arcadia/platform';

const AudioIndexFile = z.object({
  contract: z.literal('arcadia.audio-index/v1'),
  tracks: z.array(z.object({ file: z.string().min(1), durationSeconds: z.number().nonnegative() })),
});

export class FsAudioIndex implements AudioIndexInterface {
  constructor(private readonly sourcesRoot: string) {}

  async write(bookSlug: string, tracks: readonly AudioTrack[]): Promise<void> {
    const path = this.#path(bookSlug);
    await mkdir(dirname(path), { recursive: true });
    const body = { contract: 'arcadia.audio-index/v1', tracks };
    await writeFile(path, `${JSON.stringify(body, null, 2)}\n`);
  }

  async read(bookSlug: string): Promise<AudioTrack[] | undefined> {
    let text: string;
    try {
      text = await readFile(this.#path(bookSlug), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
    return AudioIndexFile.parse(JSON.parse(text)).tracks;
  }

  #path(bookSlug: string): string {
    return confineToRoot(`${bookSlug}/audio-index.json`, this.sourcesRoot);
  }
}
