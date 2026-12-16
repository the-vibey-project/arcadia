import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EpubMarkdownCleaner } from '../src/content/epub-markdown-cleaner';
import { GlobMatcher } from '../src/content/glob-matcher';
import { MarkdownReader } from '../src/content/markdown-reader';
import { MarkdownSectionParser } from '../src/content/markdown-sections';
import { PandocReader } from '../src/content/pandoc-reader';
import { SourceReaderRouter } from '../src/content/source-reader-router';
import type { CommandRunnerInterface } from '../src/system/interfaces/command-runner.interface';
import { tempDir } from './helpers';

const parser = new MarkdownSectionParser();

describe('MarkdownSectionParser', () => {
  it('splits on ATX headings, outside code fences, after front matter', () => {
    const md = [
      '---',
      'title: x',
      '---',
      '# One #',
      'Intro text.',
      '```sh',
      '# a comment, not a heading',
      '```',
      '## Two',
      '',
      'Body.',
    ].join('\n');
    expect(parser.parse(md, '01')).toEqual([
      {
        depth: 1,
        heading: 'One',
        body: 'Intro text.\n```sh\n# a comment, not a heading\n```',
        sourceKey: '01',
      },
      { depth: 2, heading: 'Two', body: 'Body.', sourceKey: '01' },
    ]);
  });

  it('drops a closing run of # but keeps a # that belongs to the title', () => {
    expect(parser.parse('## Setup ##\n# Learning C#\n# #').map((x) => x.heading)).toEqual([
      'Setup',
      'Learning C#',
      '',
    ]);
  });

  it('keeps text before the first heading under the fallback title, and only if there is some', () => {
    expect(parser.parse('Opening words.\n\n## Later\nx', undefined, 'Preface')).toEqual([
      { depth: 1, heading: 'Preface', body: 'Opening words.' },
      { depth: 2, heading: 'Later', body: 'x' },
    ]);
    expect(parser.parse('\n\n# Untitled\n')).toEqual([{ depth: 1, heading: 'Untitled', body: '' }]);
    expect(parser.parse('')).toEqual([]);
  });
});

describe('GlobMatcher', () => {
  const glob = new GlobMatcher();
  it.each([
    ['01_Autism Chap 1.md', '[0-9][0-9]_*.md', true],
    ['00_phase1_claim.md', '00_phase*', true],
    ['38_bibliography.md', '3?_bibliography.md', true],
    ['a.md', '[!a].md', false],
    ['b.md', '[!a].md', true],
    ['notes.mdx', '*.md', false],
    ['x.md', 'x?md', true],
    ['[draft].md', '[draft*', true],
    ['[draft', '[draft', true],
    ['a+b.md', 'a+b.md', true],
  ])('%s against %s is %s', (name, pattern, expected) => {
    expect(glob.matches(name, pattern)).toBe(expected);
  });
});

describe('MarkdownReader', () => {
  it('reads a folder in natural order, keyed by each file number', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, '10_ten.md'), '# Ten\nt');
    await writeFile(join(dir, '2_two.md'), 'No heading here.');
    await writeFile(join(dir, 'notes.txt'), '# ignored');
    await writeFile(join(dir, 'appendix.markdown'), '# Appendix\na');
    const document = await new MarkdownReader().read(dir, 'book');
    expect(document.sections).toEqual([
      { depth: 1, heading: 'two', body: 'No heading here.', sourceKey: '2' },
      { depth: 1, heading: 'Ten', body: 't', sourceKey: '10' },
      { depth: 1, heading: 'Appendix', body: 'a' },
    ]);
  });

  it('reads a single file', async () => {
    const dir = await tempDir();
    const file = join(dir, 'book.md');
    await writeFile(file, '# Only\nx');
    expect((await new MarkdownReader(parser).read(file, 'b')).sections).toHaveLength(1);
  });
});

class FakeRunner implements CommandRunnerInterface {
  calls: [string, readonly string[]][] = [];
  output = 'Front matter text\n\n# Chapter\nBody';
  run(command: string, args: readonly string[]): Promise<string> {
    this.calls.push([command, args]);
    return Promise.resolve(this.output);
  }
}

describe('PandocReader', () => {
  it('converts through pandoc to GitHub Markdown with ATX headings', async () => {
    const runner = new FakeRunner();
    const document = await new PandocReader(runner).read('/s/book.docx', 'b');
    expect(runner.calls).toEqual([
      ['pandoc', ['/s/book.docx', '--to=gfm', '--wrap=none', '--markdown-headings=atx']],
    ]);
    expect(document.sections.map((s) => s.heading)).toEqual(['.docx', 'Chapter']);
  });

  it('cleans an EPUB before parsing it, in any letter case', async () => {
    const runner = new FakeRunner();
    runner.output = TEX4HT;
    const document = await new PandocReader(runner).read('/s/Book.EPUB', 'b');
    expect(document.sections.map((s) => s.heading)).toEqual([
      'The Call',
      'A Section',
      'Already Top',
    ]);
  });
});

const LABEL = '<span class="titlemark">Chapter One</span>';
const TEX4HT = [
  '![](cover.jpg)',
  '<div class="titlepage">',
  '## <span id="x"></span>Contents',
  `## ${LABEL}<span id="a"></span>The Call  `,
  '<!-- l. 28 -->',
  'Opening <span class="rm">words</span>.',
  '### <span id="b"></span>A Section',
  '# Already Top',
  '</div>',
  '## <span id="c"></span>About the Author',
  'Bio.',
].join('\n');

describe('EpubMarkdownCleaner', () => {
  const cleaner = new EpubMarkdownCleaner();

  it('keeps only the labelled chapters, promotes headings and strips the markup', () => {
    expect(cleaner.clean(TEX4HT)).toBe(
      ['# The Call', '', 'Opening words.', '## A Section', '# Already Top', ''].join('\n'),
    );
  });

  it('keeps chapters to the end when no closing page follows', () => {
    const text = cleaner.clean(`## ${LABEL}One\nBody`);
    expect(text).toBe('# One\nBody');
  });

  it('only strips markup when the book labels no chapters', () => {
    expect(cleaner.clean('Front\n\n## <span id="a"></span>Intro\r\n<div>\nText')).toBe(
      'Front\n\n## Intro\n\nText',
    );
  });
});

describe('SourceReaderRouter', () => {
  const tagged = (tag: string) => ({
    read: (_path: string, bookSlug: string) =>
      Promise.resolve({ bookSlug, sections: [{ depth: 1, heading: tag, body: '' }] }),
  });
  const router = new SourceReaderRouter(tagged('markdown'), tagged('pandoc'));
  const heading = async (path: string) => (await router.read(path, 'b')).sections[0]?.heading;

  it('routes folders and Markdown to the Markdown reader, office formats to pandoc', async () => {
    const dir = await tempDir();
    await mkdir(join(dir, 'manuscript'));
    for (const name of ['a.md', 'b.epub', 'c.pdf', 'd']) await writeFile(join(dir, name), '');
    expect(await heading(join(dir, 'manuscript'))).toBe('markdown');
    await mkdir(join(dir, 'single'));
    await writeFile(join(dir, 'single', 'book.docx'), '');
    expect(await heading(join(dir, 'single'))).toBe('pandoc');
    expect(await heading(join(dir, 'a.md'))).toBe('markdown');
    expect(await heading(join(dir, 'b.epub'))).toBe('pandoc');
    await expect(router.read(join(dir, 'c.pdf'), 'b')).rejects.toThrow('.pdf: no reader yet');
    await expect(router.read(join(dir, 'd'), 'b')).rejects.toThrow(
      `${join(dir, 'd')}: no reader yet`,
    );
  });
});
