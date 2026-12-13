import { describe, expect, it } from 'vitest';
import { SegmentationPolicy, isoDate, type SourceDocument } from '@arcadia/domain';
import { ImportBook } from '../src/import-book';
import type {
  BookManifest,
  FigureRendererInterface,
  ManifestWriterInterface,
  SourceReaderInterface,
} from '../src/interfaces/import-ports.interface';
import type { LatexFigure } from '@arcadia/domain';

const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(' ');

class FakeReader implements SourceReaderInterface {
  constructor(private readonly document: SourceDocument) {}
  read(): Promise<SourceDocument> {
    return Promise.resolve(this.document);
  }
}

class MemoryWriter implements ManifestWriterInterface {
  written: BookManifest[] = [];
  write(manifest: BookManifest): Promise<void> {
    this.written.push(manifest);
    return Promise.resolve();
  }
}

const document: SourceDocument = {
  bookSlug: 'Second Book',
  sections: [
    { depth: 1, heading: 'Who Is Yeshua?', body: words(400) },
    { depth: 1, heading: 'The Prophets', body: words(600) },
  ],
};
const clock = { today: () => isoDate('2027-02-01') };

describe('ImportBook', () => {
  it('writes a v1 manifest and cuts excerpt-only books to the 10% cap', async () => {
    const writer = new MemoryWriter();
    const result = await new ImportBook(new FakeReader(document), writer, clock).run({
      sourcePath: 'content/sources/second-book',
      bookSlug: 'second-book',
      title: 'Second Book',
      rights: { text: 'excerpt', audio: 'excerpt' },
    });

    expect(result).toEqual({
      bookSlug: 'second-book',
      chapters: 2,
      lessons: 2,
      publishedWords: 100,
      totalWords: 1000,
      audioChapters: 0,
      unmatchedTracks: [],
      chaptersWithoutAudio: [
        'second-book/who-is-yeshua',
        'second-book/the-prophets',
      ],
    });
    const [manifest] = writer.written;
    expect(manifest).toMatchObject({
      contract: 'arcadia.content-manifest/v1',
      bookSlug: 'second-book',
      title: 'Second Book',
      generatedOn: '2027-02-01',
      rights: { text: 'excerpt', audio: 'excerpt' },
      access: { free: 'first-chapter' },
      stats: { totalWords: 1000, publishedWords: 100 },
      audio: [],
    });
    const first = manifest?.chapters[0]?.lessons[0];
    expect(first?.words).toBe(50);
    expect(first?.minutes).toBe(1);
    expect(first?.body.endsWith('w49 …')).toBe(true);
  });

  it('publishes full text untouched once rights allow it', async () => {
    const writer = new MemoryWriter();
    const result = await new ImportBook(
      new FakeReader(document),
      writer,
      clock,
      new SegmentationPolicy({ minWords: 10, maxWords: 2000 }),
    ).run({
      sourcePath: 'x',
      bookSlug: 'second-book',
      title: 'Second Book',
      rights: { text: 'excerpt', audio: 'none', textFullFrom: isoDate('2027-01-01') },
      access: { free: 'all' },
    });
    expect(result.publishedWords).toBe(1000);
    expect(writer.written[0]?.access).toEqual({ free: 'all' });
    expect(writer.written[0]?.chapters[1]?.lessons[0]?.body).toBe(words(600));
  });

  it("resolves a repository's relative links when the request gives their bases", async () => {
    const linked: SourceDocument = {
      bookSlug: 'docs',
      sections: [{ depth: 1, heading: 'Start', body: `See [the setup](SETUP.md). ${words(300)}` }],
    };
    const run = async (links?: { base: string }) => {
      const writer = new MemoryWriter();
      await new ImportBook(new FakeReader(linked), writer, clock).run({
        sourcePath: 'x',
        bookSlug: 'docs',
        title: 'Docs',
        rights: { text: 'full', audio: 'none' },
        ...(links ? { links } : {}),
      });
      return writer.written[0]?.chapters[0]?.lessons[0]?.body ?? '';
    };
    expect(await run({ base: 'https://example.org/docs/' })).toContain(
      '[the setup](https://example.org/docs/SETUP.md)',
    );
    expect(await run()).toContain('[the setup](SETUP.md)');
  });

  it("applies the request's outline before segmenting", async () => {
    const paper: SourceDocument = {
      bookSlug: 'paper',
      sections: [
        { depth: 1, heading: 'Paper', body: words(50), sourceKey: '01' },
        { depth: 2, heading: 'Argument', body: words(400), sourceKey: '01' },
        { depth: 2, heading: 'References', body: words(300), sourceKey: '01' },
      ],
    };
    const writer = new MemoryWriter();
    await new ImportBook(new FakeReader(paper), writer, clock).run({
      sourcePath: 'x',
      bookSlug: 'paper',
      title: 'Paper',
      rights: { text: 'full', audio: 'none' },
      outline: { promoteKeys: ['01'], omit: ['Paper', 'References'] },
    });
    expect(writer.written[0]?.chapters.map((c) => c.title)).toEqual(['Argument']);
  });

  describe('a paper with ```latex fences', () => {
    class MemoryRenderer implements FigureRendererInterface {
      drawn: { book: string; keys: string[] }[] = [];
      render(book: string, figures: readonly LatexFigure[]) {
        this.drawn.push({ book, keys: figures.map((f) => f.key) });
        return Promise.resolve({ drawn: figures.length, reused: 0 });
      }
    }
    const figure = (label: string) =>
      `\`\`\`latex\n\\begin{figure}\n\\begin{tikzpicture}\\end{tikzpicture}\n\\label{fig:${label}}\n\\end{figure}\n\`\`\``;
    const paper: SourceDocument = {
      bookSlug: 'paper',
      sections: [
        { depth: 1, heading: 'Kept', body: `${words(300)}\n\n${figure('kept')}` },
        { depth: 1, heading: 'Links', body: `${words(300)} See [Fig. 3](#fig:linked).` },
        { depth: 1, heading: 'Omitted', body: `${figure('omitted')}\n\n${figure('linked')}` },
      ],
    };
    const request = {
      sourcePath: 'x',
      bookSlug: 'paper',
      title: 'Paper',
      rights: { text: 'full', audio: 'none' },
      outline: { omit: ['Omitted'] },
      latex: { figureBase: 'figures/', preamble: '' },
    } as const;

    it('draws the figures the course still shows or links to, numbered across the source', async () => {
      const writer = new MemoryWriter();
      const renderer = new MemoryRenderer();
      const result = await new ImportBook(
        new FakeReader(paper),
        writer,
        clock,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        renderer,
      ).run(request);
      expect(renderer.drawn).toEqual([{ book: 'paper', keys: ['kept', 'linked'] }]);
      expect(result.figures).toEqual({ drawn: 2, reused: 0 });
      const bodies = writer.written[0]?.chapters.flatMap((c) => c.lessons.map((l) => l.body));
      expect(bodies?.[0]).toContain('![Figure 1](figures/kept.svg "Figure 1")');
      expect(bodies?.[1]).toContain('See [Fig. 3](figures/linked.svg).');
    });

    it('refuses to import figures it has no way to draw', async () => {
      const run = new ImportBook(new FakeReader(paper), new MemoryWriter(), clock).run(request);
      await expect(run).rejects.toThrow('paper: 2 figure(s) to draw and no renderer');
    });

    it('needs no renderer when the fences hold no figures', async () => {
      const prose: SourceDocument = { bookSlug: 'paper', sections: paper.sections.slice(1, 2) };
      const result = await new ImportBook(new FakeReader(prose), new MemoryWriter(), clock).run({
        ...request,
        outline: { omit: [] },
      });
      expect(result.figures).toEqual({ drawn: 0, reused: 0 });
    });
  });

  it('falls back to the requested slug for an empty source', async () => {
    const writer = new MemoryWriter();
    const result = await new ImportBook(
      new FakeReader({ bookSlug: 'x', sections: [] }),
      writer,
      clock,
    ).run({
      sourcePath: 'x',
      bookSlug: 'empty-book',
      title: 'Empty',
      rights: { text: 'full', audio: 'none' },
    });
    expect(result).toMatchObject({ chapters: 0, lessons: 0, publishedWords: 0 });
    expect(writer.written[0]?.bookSlug).toBe('empty-book');
  });

  describe('audio', () => {
    const tagged: SourceDocument = {
      bookSlug: 'b',
      sections: [
        { depth: 1, heading: 'Intro', body: words(400), sourceKey: '00' },
        { depth: 1, heading: 'One', body: words(400), sourceKey: '01' },
        { depth: 1, heading: 'Workbook', body: words(400), sourceKey: '36' },
      ],
    };
    const tracks = [
      { file: '00-opening-credits.mp3', durationSeconds: 20 },
      { file: '01-00-intro.mp3', durationSeconds: 120.6 },
      { file: '02-01-one.mp3', durationSeconds: 900 },
    ];
    const run = (rights: { text: 'full'; audio: 'none' | 'excerpt' | 'full' }) => {
      const writer = new MemoryWriter();
      return new ImportBook(new FakeReader(tagged), writer, clock)
        .run({ sourcePath: 'x', bookSlug: 'b', title: 'B', rights, audio: { tracks } })
        .then((result) => ({ result, manifest: writer.written[0] as BookManifest }));
    };

    it('aligns tracks to chapters and caps the sample at the track length', async () => {
      const { result, manifest } = await run({ text: 'full', audio: 'excerpt' });
      expect(manifest.audio).toEqual([
        {
          chapterId: 'b/intro',
          track: '01-00-intro.mp3',
          durationSeconds: 120.6,
          publishSeconds: 120,
          clips: [{ lessonId: 'b/intro/intro', start: 0, seconds: 120.6 }],
        },
        {
          chapterId: 'b/one',
          track: '02-01-one.mp3',
          durationSeconds: 900,
          publishSeconds: 0,
          clips: [],
        },
      ]);
      expect(result).toMatchObject({
        audioChapters: 2,
        unmatchedTracks: ['00-opening-credits.mp3'],
        chaptersWithoutAudio: ['b/workbook'],
      });
    });

    it('publishes whole tracks when the audio rights are full', async () => {
      const { manifest } = await run({ text: 'full', audio: 'full' });
      expect(manifest.audio.map((a) => a.publishSeconds)).toEqual(['full', 'full']);
      expect(manifest.audio[1]?.clips).toEqual([{ lessonId: 'b/one/one', start: 0, seconds: 900 }]);
    });
  });
});
