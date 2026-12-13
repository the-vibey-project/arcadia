import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CatalogLoader } from '../src/catalog/catalog-loader';
import { tempDir } from './helpers';

const CATALOG = `contract: arcadia.source-catalog/v1
books:
  sample-book:
    manuscript: { root: private-drive, path: manuscripts/sample-book }
    include: ['[0-9][0-9]_*.md']
    exclude: ['00_phase*']
    audio: { root: private-drive, path: audiobook/sample-book/chapters }
  vibey-paper:
    manuscript: { root: git, path: vibey/docs }
    include: ['paper.md']
  curated:
    manuscript: { root: git, path: tool/docs }
    files: [GETTING_STARTED.md, adr/0006-onion.md]
`;

const BOOK = `title: Sample Book
wing: faith_culture
rights:
  text: excerpt
  audio: excerpt
  textFullFrom: 2027-03-01
  audioFullFrom: 2027-06-01
audio:
  keyPattern: '^\\d+-(\\d+)-'
segmentation:
  minWords: 250
  maxWords: 1200
group:
  guide: 36_workbook.md
  names: { Epilogue: 34 }
  minutes: 75
themes:
  - { title: Autism & Faith, tags: [autism] }
  - { title: More Essays }
access: { free: all }
`;

const sources = async (files: Record<string, string>) => {
  const root = await tempDir();
  for (const [name, text] of Object.entries(files)) {
    await mkdir(join(root, name, '..'), { recursive: true });
    await writeFile(join(root, name), text);
  }
  return root;
};

describe('CatalogLoader', () => {
  it('parses the catalog, defaulting exclude to nothing', async () => {
    const catalog = await new CatalogLoader(await sources({ 'catalog.yaml': CATALOG })).catalog();
    expect(catalog.books['vibey-paper']).toEqual({
      manuscript: { root: 'git', path: 'vibey/docs' },
      include: ['paper.md'],
      exclude: [],
    });
  });

  it.each([
    ['an absolute path', CATALOG.replace('path: vibey/docs', 'path: /home/x/vibey/docs')],
    ['a climbing path', CATALOG.replace('path: vibey/docs', 'path: ../Personal')],
    [
      'an unknown key',
      CATALOG.replace("include: ['paper.md']", "include: ['paper.md']\n    exlcude: []"),
    ],
    ['a bad slug', CATALOG.replace('vibey-paper:', 'Vibey Paper:')],
    ['neither include nor files', CATALOG.replace("    include: ['paper.md']\n", '')],
    [
      'both include and files',
      CATALOG.replace('    files: [', "    include: ['*.md']\n    files: ["),
    ],
    [
      'exclude beside files',
      CATALOG.replace('    files: [', "    exclude: ['x.md']\n    files: ["),
    ],
    ['a climbing file', CATALOG.replace('adr/0006-onion.md', '../secret.md')],
  ])('rejects %s', async (_label, text) => {
    await expect(
      new CatalogLoader(await sources({ 'catalog.yaml': text })).catalog(),
    ).rejects.toThrow();
  });

  it('resolves roots from roots.local.yaml, ~ and ARCADIA_ROOT_ variables (which win)', async () => {
    const root = await sources({
      'catalog.yaml': CATALOG,
      'roots.local.yaml': 'private-drive: ~/Drive/Books\ngit: /old/git\n',
    });
    const loader = new CatalogLoader(
      root,
      { ARCADIA_ROOT_GIT: '/src', ARCADIA_ROOT_EMPTY: '', PATH: '/bin' },
      '/home/a',
    );
    expect(await loader.stageEntry('sample-book')).toEqual({
      bookSlug: 'sample-book',
      manuscript: '/home/a/Drive/Books/manuscripts/sample-book',
      include: ['[0-9][0-9]_*.md'],
      exclude: ['00_phase*'],
      audio: '/home/a/Drive/Books/audiobook/sample-book/chapters',
    });
    expect((await loader.stageEntry('vibey-paper')).manuscript).toBe('/src/vibey/docs');
    expect(await loader.stageEntry('curated')).toEqual({
      bookSlug: 'curated',
      manuscript: '/src/tool/docs',
      include: [],
      exclude: [],
      files: ['GETTING_STARTED.md', 'adr/0006-onion.md'],
    });
  });

  it('explains how to set a missing root, and refuses a book outside the catalog', async () => {
    const loader = new CatalogLoader(await sources({ 'catalog.yaml': CATALOG }));
    await expect(loader.stageEntry('vibey-paper')).rejects.toThrow(
      'root "git" is not set on this machine: add it to content/sources/roots.local.yaml or set ARCADIA_ROOT_GIT',
    );
    await expect(loader.stageEntry('sample-book')).rejects.toThrow(
      'ARCADIA_ROOT_PRIVATE_DRIVE',
    );
    await expect(loader.stageEntry('nope')).rejects.toThrow('nope is not in catalog.yaml');
  });

  it('rethrows a broken roots file instead of treating it as missing', async () => {
    const root = await sources({ 'catalog.yaml': CATALOG, 'roots.local.yaml': 'git: [1, 2]\n' });
    await expect(new CatalogLoader(root).stageEntry('vibey-paper')).rejects.toThrow();
  });

  it('reads a full book config into domain rights and a compiled key pattern', async () => {
    const loader = new CatalogLoader(await sources({ 'b/book.yaml': BOOK }));
    const book = await loader.book('b');
    expect(book).toEqual({
      title: 'Sample Book',
      wing: 'faith_culture',
      rights: {
        text: 'excerpt',
        audio: 'excerpt',
        textFullFrom: '2027-03-01',
        audioFullFrom: '2027-06-01',
      },
      audioKeyPattern: /^\d+-(\d+)-/,
      segmentation: { minWords: 250, maxWords: 1200 },
      group: { guide: '36_workbook.md', names: { Epilogue: 34 }, minutes: 75 },
      themes: [{ title: 'Autism & Faith', tags: ['autism'] }, { title: 'More Essays' }],
      access: { free: 'all' },
    });
  });

  it('reads a bare group setting, and refuses a guide outside the manuscript folder', async () => {
    const base = 'title: B\nwing: bridge\nrights: { text: full, audio: none }\n';
    const bare = await new CatalogLoader(
      await sources({ 'b/book.yaml': `${base}group: { guide: guide.md }\n` }),
    ).book('b');
    expect(bare.group).toEqual({ guide: 'guide.md' });
    await expect(
      new CatalogLoader(
        await sources({ 'b/book.yaml': `${base}group: { guide: ../secret.md }\n` }),
      ).book('b'),
    ).rejects.toThrow(/staged Markdown file name/);
  });

  it('reads a source URL, ending it with a slash, and refuses one that is not https', async () => {
    const at = (url: string) =>
      `title: B\nwing: code_ai\nrights: { text: full, audio: none }\nsourceUrl: ${url}\n`;
    const read = async (url: string) =>
      new CatalogLoader(await sources({ 'b/book.yaml': at(url) })).book('b');
    expect((await read('https://github.com/o/r/blob/main/docs')).sourceUrl).toBe(
      'https://github.com/o/r/blob/main/docs/',
    );
    expect((await read('https://github.com/o/r/blob/main/docs/')).sourceUrl).toBe(
      'https://github.com/o/r/blob/main/docs/',
    );
    await expect(read('http://example.org/docs/')).rejects.toThrow();
  });

  it('reads a book details block, leaving out what it does not say', async () => {
    const base = 'title: B\nwing: faith_culture\nrights: { text: full, audio: none }\n';
    const read = async (extra: string) =>
      new CatalogLoader(await sources({ 'b/book.yaml': `${base}${extra}` })).book('b');
    expect(
      (
        await read(
          'book: { isbn: 979-8274310628, amazonUrl: "https://shop.example.com/book", published: 2025, blurb: Feelings and faith. }\n',
        )
      ).details,
    ).toEqual({
      isbn: '979-8274310628',
      amazonUrl: 'https://shop.example.com/book',
      published: '2025',
      blurb: 'Feelings and faith.',
    });
    expect((await read('book: { isbn: "1" }\n')).details).toEqual({ isbn: '1' });
    expect((await read('book: { blurb: Only this. }\n')).details).toEqual({ blurb: 'Only this.' });
    expect((await read('')).details).toBeUndefined();
    await expect(read('book: { amazonUrl: "http://amazon.com/x" }\n')).rejects.toThrow();
    await expect(read('book: { published: "May 2025" }\n')).rejects.toThrow();
  });

  it('reads where a book was published first, defaulting a docs base to its source URL', async () => {
    const base = 'title: B\nwing: bridge\nrights: { text: full, audio: none }\n';
    const read = async (extra: string) =>
      new CatalogLoader(await sources({ 'b/book.yaml': `${base}${extra}` })).book('b');
    expect(
      (await read('original: { base: "https://e.example/essays/", match: essay-file }\n')).original,
    ).toEqual({ base: 'https://e.example/essays/', match: 'essay-file' });
    expect(
      (
        await read(
          'sourceUrl: https://github.com/o/r/blob/main/docs\noriginal: { match: catalog-file }\n',
        )
      ).original,
    ).toEqual({ base: 'https://github.com/o/r/blob/main/docs/', match: 'catalog-file' });
    await expect(read('original: { match: catalog-file }\n')).rejects.toThrow(/original/);
    await expect(read('original: { match: essay-file }\n')).rejects.toThrow(/original/);
    await expect(
      read('original: { base: "http://e.example/", match: essay-file }\n'),
    ).rejects.toThrow();
  });

  it('reads an outline, either part alone or both', async () => {
    const at = (outline: string) =>
      `title: B\nwing: code_ai\nrights: { text: full, audio: none }\noutline: ${outline}\n`;
    const read = async (outline: string) =>
      (await new CatalogLoader(await sources({ 'b/book.yaml': at(outline) })).book('b')).outline;
    expect(await read('{ promote: [paper.md], omit: [References] }')).toEqual({
      promote: ['paper.md'],
      omit: ['References'],
    });
    expect(await read('{ omit: [References] }')).toEqual({ omit: ['References'] });
    expect(await read('{ promote: [paper.md] }')).toEqual({ promote: ['paper.md'] });
    const maths = 'title: B\nwing: code_ai\nrights: { text: full, audio: none }\nmath: true\n';
    expect((await new CatalogLoader(await sources({ 'b/book.yaml': maths })).book('b')).math).toBe(
      true,
    );
    await expect(read('{ promote: [../x.md] }')).rejects.toThrow();
  });

  it('reads latex fences only for a book that renders math', async () => {
    const base = 'title: B\nwing: code_ai\nrights: { text: full, audio: none }\n';
    const read = async (yaml: string) =>
      (await new CatalogLoader(await sources({ 'b/book.yaml': base + yaml })).book('b')).latex;
    expect(await read('math: true\nlatex: { preamble: figures.tex }\n')).toEqual({
      preamble: 'figures.tex',
    });
    expect(await read('math: true\nlatex: {}\n')).toEqual({});
    await expect(read('latex: {}\n')).rejects.toThrow('latex needs math: true');
    await expect(read('math: true\nlatex: { preamble: ../x.tex }\n')).rejects.toThrow();
  });

  it('resolves the reserved repo root to the repository, and refuses to redefine it', async () => {
    const catalog = `contract: arcadia.source-catalog/v1
books:
  demo:
    manuscript: { root: repo, path: content/fixtures/demo }
    include: ['*.md']
`;
    const loader = new CatalogLoader(
      await sources({ 'catalog.yaml': catalog }),
      {},
      '/home/a',
      '/repo',
    );
    expect((await loader.stageEntry('demo')).manuscript).toBe('/repo/content/fixtures/demo');
    const local = await sources({ 'catalog.yaml': catalog, 'roots.local.yaml': 'repo: /x\n' });
    await expect(
      new CatalogLoader(local, {}, '/home/a', '/repo').stageEntry('demo'),
    ).rejects.toThrow(/reserved/);
    const fromEnv = new CatalogLoader(
      await sources({ 'catalog.yaml': catalog }),
      { ARCADIA_ROOT_REPO: '/x' },
      '/home/a',
      '/repo',
    );
    await expect(fromEnv.stageEntry('demo')).rejects.toThrow(/reserved/);
  });

  it('reads listed: false, and leaves listed out otherwise', async () => {
    const base = 'title: B\nwing: bridge\nrights: { text: full, audio: none }\n';
    const hidden = await new CatalogLoader(
      await sources({ 'b/book.yaml': `${base}listed: false\n` }),
    ).book('b');
    expect(hidden.listed).toBe(false);
    const shown = await new CatalogLoader(
      await sources({ 'b/book.yaml': `${base}listed: true\n` }),
    ).book('b');
    expect('listed' in shown).toBe(false);
  });

  it('leaves optional book fields out rather than undefined', async () => {
    const minimal =
      'title: B\nwing: code_ai\nrights: { text: full, audio: none }\nsegmentation: {}\n';
    const book = await new CatalogLoader(await sources({ 'b/book.yaml': minimal })).book('b');
    expect(book).toEqual({
      title: 'B',
      wing: 'code_ai',
      rights: { text: 'full', audio: 'none' },
      segmentation: {},
    });
    const bare = 'title: B\nwing: bridge\nrights: { text: full, audio: none }\n';
    expect(
      await new CatalogLoader(await sources({ 'b/book.yaml': bare })).book('b'),
    ).not.toHaveProperty('segmentation');
  });
});
