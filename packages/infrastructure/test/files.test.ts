import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isoDate } from '@arcadia/domain';
import type { BookManifest } from '@arcadia/application';
import { FsManifestReader } from '../src/content/fs-manifest-reader';
import { FsManifestWriter } from '../src/content/fs-manifest-writer';
import { FsSourceStager } from '../src/content/fs-source-stager';
import { tempDir } from './helpers';

const manifest: BookManifest = {
  contract: 'arcadia.content-manifest/v1',
  bookSlug: 'b',
  title: 'B',
  generatedOn: isoDate('2026-12-09'),
  rights: { text: 'excerpt', audio: 'none' },
  access: { free: 'first-chapter' },
  stats: { totalWords: 100, publishedWords: 10 },
  chapters: [
    {
      id: 'b/intro',
      index: 0,
      title: 'Intro "quoted"',
      sourceKey: '00',
      lessons: [
        { id: 'b/intro/start', index: 0, title: 'Start', body: 'Hello …', words: 2, minutes: 1 },
      ],
    },
  ],
  audio: [],
};

describe('FsManifestWriter', () => {
  it('writes the manifest without bodies and one front-mattered file per lesson', async () => {
    const out = await tempDir();
    await mkdir(join(out, 'b/lessons/99-gone'), { recursive: true });
    await writeFile(join(out, 'b/lessons/99-gone/01-old.md'), 'stale');
    await new FsManifestWriter(out).write(manifest);

    expect(await readdir(join(out, 'b/lessons'))).toEqual(['01-intro']);
    const lesson = await readFile(join(out, 'b/lessons/01-intro/01-start.md'), 'utf8');
    expect(lesson).toBe(
      '---\nid: b/intro/start\ntitle: "Start"\nchapter: "Intro \\"quoted\\""\nwords: 2\nminutes: 1\n---\n\n# Start\n\nHello …\n',
    );
    const written = JSON.parse(await readFile(join(out, 'b/manifest.json'), 'utf8')) as {
      chapters: { lessons: Record<string, unknown>[] }[];
    };
    expect(written.chapters[0]?.lessons[0]).toEqual({
      id: 'b/intro/start',
      index: 0,
      title: 'Start',
      words: 2,
      minutes: 1,
      file: 'lessons/01-intro/01-start.md',
    });
  });

  it('keeps the earlier date when nothing but the date changed', async () => {
    const out = await tempDir();
    const writer = new FsManifestWriter(out);
    const dated = async () =>
      (JSON.parse(await readFile(join(out, 'b/manifest.json'), 'utf8')) as BookManifest)
        .generatedOn;
    await writer.write(manifest);
    await writer.write({ ...manifest, generatedOn: isoDate('2026-12-12') });
    expect(await dated()).toBe('2026-12-09');
    await writer.write({ ...manifest, title: 'B2', generatedOn: isoDate('2026-12-12') });
    expect(await dated()).toBe('2026-12-12');
  });

  it('refuses a slug that would write outside its root', async () => {
    await expect(
      new FsManifestWriter(await tempDir()).write({ ...manifest, bookSlug: '../escape' }),
    ).rejects.toThrow(/escapes allowed root/);
  });
});

describe('FsSourceStager', () => {
  it('lists matching files only, then replaces the staged folder with them', async () => {
    const drive = await tempDir();
    const sources = await tempDir();
    for (const name of ['10_ten.md', '2_two.md', '00_phase1.md', 'cover.jpg']) {
      await writeFile(join(drive, name), name);
    }
    await mkdir(join(drive, '03_folder.md'));
    const stager = new FsSourceStager(sources);
    const files = await stager.list(drive, ['[0-9]*_*.md'], ['00_phase*']);
    expect(files).toEqual(['2_two.md', '10_ten.md']);

    await mkdir(join(sources, 'b/manuscript'), { recursive: true });
    await writeFile(join(sources, 'b/manuscript/old.md'), 'gone upstream');
    await stager.copy(
      drive,
      files.map((f) => ({ from: f, to: f })),
      'b',
    );
    expect(await readdir(join(sources, 'b/manuscript'))).toEqual(['10_ten.md', '2_two.md']);
    expect(await readFile(join(sources, 'b/manuscript/2_two.md'), 'utf8')).toBe('2_two.md');
  });

  it('copies a file from a subfolder under its staged name', async () => {
    const drive = await tempDir();
    const sources = await tempDir();
    await mkdir(join(drive, 'adr'));
    await writeFile(join(drive, 'adr/0006-onion.md'), '# ADR 0006');
    await new FsSourceStager(sources).copy(
      drive,
      [{ from: 'adr/0006-onion.md', to: '02_0006-onion.md' }],
      'c',
    );
    expect(await readFile(join(sources, 'c/manuscript/02_0006-onion.md'), 'utf8')).toBe(
      '# ADR 0006',
    );
  });
});

describe('FsManifestReader', () => {
  it('reads back what the writer wrote, and rejects a malformed manifest', async () => {
    const out = await tempDir();
    await new FsManifestWriter(out).write(manifest);
    const summary = await new FsManifestReader(out).read('b');
    expect(summary.chapters).toEqual([expect.objectContaining({ id: 'b/intro', index: 0 })]);
    await writeFile(join(out, 'b/manifest.json'), '{"contract":"other"}');
    await expect(new FsManifestReader(out).read('b')).rejects.toThrow();
  });
});
