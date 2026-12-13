import { describe, expect, it } from 'vitest';
import type { AudioTrack } from '@arcadia/domain';
import { StageBook } from '../src/stage-book';
import type {
  AudioCatalogInterface,
  AudioIndexInterface,
  SourceStagerInterface,
  StageEntry,
  StagedFile,
} from '../src/interfaces/stage-ports.interface';

class FakeStager implements SourceStagerInterface {
  copied: string[] = [];
  staged: StagedFile[] = [];
  listed = 0;
  constructor(private readonly files: string[]) {}
  list(): Promise<string[]> {
    this.listed += 1;
    return Promise.resolve(this.files);
  }
  copy(_dir: string, files: readonly StagedFile[]): Promise<void> {
    this.staged.push(...files);
    this.copied.push(...files.map((f) => f.to));
    return Promise.resolve();
  }
}

class FakeAudio implements AudioCatalogInterface, AudioIndexInterface {
  written: AudioTrack[] = [];
  constructor(private readonly tracks: AudioTrack[]) {}
  list(): Promise<AudioTrack[]> {
    return Promise.resolve(this.tracks);
  }
  write(_slug: string, tracks: readonly AudioTrack[]): Promise<void> {
    this.written.push(...tracks);
    return Promise.resolve();
  }
  read(): Promise<AudioTrack[] | undefined> {
    return Promise.resolve(undefined);
  }
}

const entry: StageEntry = {
  bookSlug: 'sample-book',
  manuscript: '/drive/Books/manuscripts/sample-book',
  include: ['*.md'],
  exclude: [],
  audio: '/drive/Books/audiobook/sample-book/chapters',
};

describe('StageBook', () => {
  it('indexes the audio and copies the manuscript files', async () => {
    const stager = new FakeStager(['01_one.md', '36_workbook.md']);
    const audio = new FakeAudio([{ file: '02-01-one.mp3', durationSeconds: 60 }]);
    const result = await new StageBook(stager, audio, audio).run(entry);
    expect(result).toEqual({
      bookSlug: 'sample-book',
      files: ['01_one.md', '36_workbook.md'],
      tracks: 1,
    });
    expect(stager.copied).toEqual(['01_one.md', '36_workbook.md']);
    expect(audio.written).toHaveLength(1);
  });

  it('stages a book with no audiobook', async () => {
    const audio = new FakeAudio([]);
    const textOnly: StageEntry = {
      bookSlug: entry.bookSlug,
      manuscript: entry.manuscript,
      include: entry.include,
      exclude: entry.exclude,
    };
    const result = await new StageBook(new FakeStager(['a.md']), audio, audio).run(textOnly);
    expect(result.tracks).toBe(0);
  });

  it('copies nothing when one file is refused by the privacy guard', async () => {
    const stager = new FakeStager(['01_one.md', 'Resume.md']);
    const audio = new FakeAudio([]);
    await expect(new StageBook(stager, audio, audio).run(entry)).rejects.toThrow(/résumé/);
    expect(stager.copied).toEqual([]);
  });

  it('refuses a private folder before listing it', async () => {
    const stager = new FakeStager(['x.md']);
    const audio = new FakeAudio([]);
    const personal = { ...entry, manuscript: '/drive/Personal/journal' };
    await expect(new StageBook(stager, audio, audio).run(personal)).rejects.toThrow(/Personal/);
  });

  it('stages a curated list in its own order, from subfolders too, without listing', async () => {
    const stager = new FakeStager(['ignored.md']);
    const audio = new FakeAudio([]);
    const curated: StageEntry = {
      bookSlug: 'docs-course-two',
      manuscript: '/git/docs-course/docs',
      include: [],
      exclude: [],
      files: ['GETTING_STARTED.md', 'BOOKS_AND_KDP.md', 'adr/0010-chapters.md'],
    };
    const result = await new StageBook(stager, audio, audio).run(curated);
    expect(stager.listed).toBe(0);
    expect(result.files).toEqual(curated.files);
    expect(stager.staged).toEqual([
      { from: 'GETTING_STARTED.md', to: '01_GETTING_STARTED.md' },
      { from: 'BOOKS_AND_KDP.md', to: '02_BOOKS_AND_KDP.md' },
      { from: 'adr/0010-chapters.md', to: '03_0010-chapters.md' },
    ]);
  });

  it('widens the order prefix for a list of a hundred files or more', async () => {
    const stager = new FakeStager([]);
    const audio = new FakeAudio([]);
    const files = Array.from({ length: 100 }, (_, i) => `f${String(i)}.md`);
    const { bookSlug, manuscript } = entry;
    await new StageBook(stager, audio, audio).run({
      bookSlug,
      manuscript,
      include: [],
      exclude: [],
      files,
    });
    expect(stager.copied[0]).toBe('001_f0.md');
    expect(stager.copied[99]).toBe('100_f99.md');
  });

  it('checks every curated file against the privacy guard before copying', async () => {
    const stager = new FakeStager([]);
    const audio = new FakeAudio([]);
    const curated = { ...entry, files: ['ok.md', 'Personal/diary.md'] };
    await expect(new StageBook(stager, audio, audio).run(curated)).rejects.toThrow(/Personal/);
    expect(stager.copied).toEqual([]);
  });

  it('fails when the include patterns match nothing', async () => {
    const audio = new FakeAudio([]);
    await expect(new StageBook(new FakeStager([]), audio, audio).run(entry)).rejects.toThrow(
      'sample-book: no manuscript files match',
    );
  });
});
