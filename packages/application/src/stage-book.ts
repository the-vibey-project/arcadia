// Use case: copy one book's allow-listed sources out of a private drive into the repo.
// The privacy guard runs on the folders first and on every file before any byte moves,
// so a refused path stops the whole book rather than staging part of it.
import { SourceCatalogPolicy, type SourceCatalogPolicyInterface } from '@arcadia/domain';
import type {
  AudioCatalogInterface,
  AudioIndexInterface,
  SourceStagerInterface,
  StageBookInterface,
  StageBookResult,
  StageEntry,
  StagedFile,
} from './interfaces/stage-ports.interface';

export class StageBook implements StageBookInterface {
  constructor(
    private readonly stager: SourceStagerInterface,
    private readonly audioCatalog: AudioCatalogInterface,
    private readonly audioIndex: AudioIndexInterface,
    private readonly policy: SourceCatalogPolicyInterface = new SourceCatalogPolicy(),
  ) {}

  async run(entry: StageEntry): Promise<StageBookResult> {
    const folders =
      entry.audio === undefined ? [entry.manuscript] : [entry.manuscript, entry.audio];
    this.policy.assertAllowed(folders);

    const files = entry.files
      ? [...entry.files]
      : await this.stager.list(entry.manuscript, entry.include, entry.exclude);
    if (files.length === 0) {
      throw new RangeError(`${entry.bookSlug}: no manuscript files match the catalog's include`);
    }
    this.policy.assertAllowed(files.map((f) => `${entry.manuscript}/${f}`));

    let tracks = 0;
    if (entry.audio !== undefined) {
      const audio = await this.audioCatalog.list(entry.audio);
      this.policy.assertAllowed(audio.map((t) => `${entry.audio as string}/${t.file}`));
      await this.audioIndex.write(entry.bookSlug, audio);
      tracks = audio.length;
    }
    const staged = entry.files ? StageBook.ordered(files) : files.map((f) => ({ from: f, to: f }));
    await this.stager.copy(entry.manuscript, staged, entry.bookSlug);
    return { bookSlug: entry.bookSlug, files, tracks };
  }

  /**
   * A curated list keeps its order through a number prefix ("01_GETTING_STARTED.md"), as
   * the reader takes a folder's files in natural order. Files from different subfolders
   * land side by side; the prefix keeps two of the same name apart.
   */
  static ordered(files: readonly string[]): StagedFile[] {
    const width = Math.max(2, String(files.length).length);
    return files.map((from, i) => ({
      from,
      to: `${String(i + 1).padStart(width, '0')}_${from.split('/').at(-1) as string}`,
    }));
  }
}
