// End to end through the real adapters: a fake drive, a catalog, stage, then import.
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LearnCli } from '../src/arcadia-cli';

const words = (count: number) => Array.from({ length: count }, (_, i) => `w${String(i)}`).join(' ');
const silentWav = (seconds: number) => {
  const rate = 8000;
  const data = seconds * rate * 2;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + data, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(data, 40);
  return b;
};

const setup = async () => {
  const repo = await mkdtemp(join(tmpdir(), 'learn-repo-'));
  const drive = await mkdtemp(join(tmpdir(), 'learn-drive-'));
  await mkdir(join(drive, 'book'), { recursive: true });
  await mkdir(join(drive, 'audio'), { recursive: true });
  await writeFile(join(drive, 'book', '00_intro.md'), `# Intro\n${words(400)}`);
  await writeFile(join(drive, 'book', '01_one.md'), `# One\n${words(600)}`);
  await writeFile(join(drive, 'book', '00_phase1_notes.md'), '# Research notes');
  await writeFile(join(drive, 'audio', '01-00-intro.wav'), silentWav(1));
  await mkdir(join(repo, 'content/sources/b'), { recursive: true });
  await writeFile(
    join(repo, 'content/sources/catalog.yaml'),
    `contract: arcadia.source-catalog/v1
books:
  b:
    manuscript: { root: drive, path: book }
    include: ['[0-9][0-9]_*.md']
    exclude: ['00_phase*']
    audio: { root: drive, path: audio }
  missing:
    manuscript: { root: drive, path: nowhere }
    include: ['*.md']
`,
  );
  await writeFile(
    join(repo, 'content/sources/b/book.yaml'),
    'title: B\nrights: { text: excerpt, audio: excerpt }\n',
  );
  const lines: string[] = [];
  const cli = new LearnCli(
    repo,
    { ARCADIA_ROOT_DRIVE: drive },
    {
      log: (l) => lines.push(l),
      error: (l) => lines.push(`ERR ${l}`),
    },
  );
  return { repo, drive, cli, lines };
};

describe('learn', () => {
  it('stages, then imports a book with its audio and the rights cap applied', async () => {
    const { repo, cli, lines } = await setup();
    expect(await cli.main(['stage', 'b'])).toBe(0);
    expect(await cli.main(['import', 'b'])).toBe(0);
    expect(lines.join('\n')).toContain('2 manuscript file(s) staged, 1 audio track(s) indexed');
    expect(lines.join('\n')).toContain('100 of 1,000 words published (10.0%)');
    const manifest = JSON.parse(
      await readFile(join(repo, 'content/generated/b/manifest.json'), 'utf8'),
    ) as {
      audio: { track: string; publishSeconds: number }[];
    };
    expect(manifest.audio).toEqual([
      {
        chapterId: 'b/intro',
        track: '01-00-intro.wav',
        durationSeconds: 1,
        publishSeconds: 1,
        clips: [{ lessonId: 'b/intro/intro', start: 0, seconds: 1 }],
      },
    ]);
  });

  it('turns a discussion guide into group sessions when book.yaml names one', async () => {
    const { repo, drive, cli, lines } = await setup();
    await writeFile(
      join(drive, 'book', '02_guide.md'),
      '# Guide\n## Session One: Start\n**Chapters 0-1 and Coda:** x\n\n1. Why?\n',
    );
    await writeFile(
      join(repo, 'content/sources/b/book.yaml'),
      'title: B\nrights: { text: full, audio: none }\n' +
        'group: { guide: 02_guide.md, names: { Finale: 9 }, minutes: 60 }\n',
    );
    expect(await cli.main(['stage', 'b'])).toBe(0);
    expect(await cli.main(['import', 'b'])).toBe(0);
    const out = lines.join('\n');
    expect(out).toContain('group guide: 1 session(s), with the guide text');
    expect(out).toContain('unresolved readings: session 1: Coda');
    const group = JSON.parse(
      await readFile(join(repo, 'content/generated/b/group.json'), 'utf8'),
    ) as { sessions: { prepare: string[]; text: { questions: string[] } }[] };
    expect(group.sessions[0]?.prepare).toEqual(['b/intro', 'b/one']);
    expect(group.sessions[0]?.text.questions).toEqual(['Why?']);
  });

  it('reports a failing book and keeps going', async () => {
    const { cli, lines } = await setup();
    expect(await cli.main(['stage', '--all'])).toBe(1);
    expect(lines.some((l) => l.startsWith('✔ b:'))).toBe(true);
    expect(lines.some((l) => l.startsWith('ERR ✘ missing:'))).toBe(true);
  });

  it("refuses a category the site's config does not define", async () => {
    const { repo, cli, lines } = await setup();
    await writeFile(
      join(repo, 'content/sources/catalog.yaml'),
      "contract: arcadia.source-catalog/v1\nbooks:\n  b:\n    manuscript: { root: drive, path: book }\n    include: ['*.md']\n",
    );
    await writeFile(
      join(repo, 'content/sources/b/book.yaml'),
      'title: B\ncategory: poetry\nrights: { text: full, audio: none }\n',
    );
    expect(await cli.main(['check'])).toBe(1);
    expect(lines.at(-1)).toMatch(
      /b\/book\.yaml: category "poetry" is not in arcadia\.config\.ts \(general\)/,
    );
    await writeFile(
      join(repo, 'content/sources/b/book.yaml'),
      'title: B\ncategory: general\nrights: { text: full, audio: none }\n',
    );
    expect(await cli.main(['check'])).toBe(0);
  });

  it('checks the catalog, and explains its usage', async () => {
    const { cli, lines } = await setup();
    expect(await cli.main(['check'])).toBe(1);
    expect(lines.at(-1)).toMatch(/missing\/book\.yaml/);
    expect(await cli.main(['import'])).toBe(2);
    expect(await cli.main(['import', 'b', '--all'])).toBe(2);
    expect(lines.at(-1)).toMatch(/^ERR usage: arcadia check/);
  });
});
