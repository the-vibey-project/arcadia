// Loads the committed catalog and book configs, strictly: an unknown key is an error, not
// something silently ignored, because a typo in `exclude` would otherwise stage files that
// were meant to stay out. Absolute paths never appear in committed files: each path names
// a root (`private-drive`), and only this machine knows where that root is, from
// `content/sources/roots.local.yaml` (gitignored) or a `ARCADIA_ROOT_PRIVATE_DRIVE` variable.
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import { isoDate, type BookRights } from '@arcadia/domain';
import type { StageEntry } from '@arcadia/application';
import { confineToRoot } from '@arcadia/platform';
import type {
  BookDetails,
  BookConfig,
  CatalogLoaderInterface,
  RootedPath,
  SourceCatalog,
} from './interfaces/catalog-loader.interface';

const Slug = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/)
  .refine((s) => !s.endsWith('-') && !s.includes('--'), { error: 'must be a lower-case slug' });
const RelativePath = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith('/') && !p.split('/').includes('..'), {
    error: 'must be a relative path inside its root',
  });
const Rooted = z.strictObject({ root: Slug, path: RelativePath });

const CatalogFile = z.strictObject({
  contract: z.literal('arcadia.source-catalog/v1'),
  books: z.record(
    Slug,
    z
      .strictObject({
        manuscript: Rooted,
        include: z.array(z.string().min(1)).min(1).optional(),
        exclude: z.array(z.string().min(1)).default([]),
        // A course curated from several files: their paths in order, subfolders allowed.
        files: z.array(RelativePath).min(1).optional(),
        audio: Rooted.optional(),
      })
      .refine(
        (b) =>
          b.files === undefined
            ? b.include !== undefined
            : b.include === undefined && b.exclude.length === 0,
        { error: 'give either include (with exclude) or files, not both' },
      ),
  ),
});

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a YYYY-MM-DD date');
const BookFile = z
  .strictObject({
    title: z.string().min(1),
    // Which shelf of the home page the course sits on: a category id from arcadia.config.ts.
    // Left out, the course goes on the first category.
    category: Slug.optional(),
    rights: z.strictObject({
      text: z.enum(['excerpt', 'full']),
      audio: z.enum(['none', 'excerpt', 'full']),
      textFullFrom: Day.optional(),
      audioFullFrom: Day.optional(),
    }),
    audio: z.strictObject({ keyPattern: z.string().min(1) }).optional(),
    segmentation: z
      .strictObject({
        minWords: z.number().int().positive().optional(),
        maxWords: z.number().int().positive().optional(),
      })
      .optional(),
    // An essay collection: each theme is a chapter of essays (see ThemedCollection).
    themes: z
      .array(
        z.strictObject({
          title: z.string().min(1),
          tags: z.array(z.string().min(1)).optional(),
        }),
      )
      .min(1)
      .optional(),
    access: z.strictObject({ free: z.enum(['first-chapter', 'all']) }).optional(),
    // false keeps a book (the demo course) off the home page; its pages still build.
    listed: z.boolean().optional(),
    // The published URL of the manuscript folder, for sources that link to their neighbours.
    sourceUrl: z.url({ protocol: /^https$/ }).optional(),
    // The published book behind the course, for its structured data (SEO): only what the author
    // writes here is ever said about it.
    book: z
      .strictObject({
        isbn: z.string().min(1).optional(),
        amazonUrl: z.url({ protocol: /^https$/ }).optional(),
        published: z
          .union([z.number().int(), z.string()])
          .transform(String)
          .pipe(
            z
              .string()
              .refine(
                (v) => /^\d{4}$/.test(v) || /^\d{4}-\d{2}-\d{2}$/.test(v),
                'a year or YYYY-MM-DD',
              ),
          )
          .optional(),
        blurb: z.string().min(1).optional(),
      })
      .optional(),
    // Where the lessons' text was published first, so their canonical URL credits it: an essay
    // on the portfolio (matched by front-matter title) or a docs page (by catalog.yaml file).
    original: z
      .strictObject({
        base: z.url({ protocol: /^https$/ }).optional(),
        match: z.enum(['essay-file', 'catalog-file']),
      })
      .optional(),
    // TeX between dollars renders as math in this book's lessons (opt-in: prices stay prose).
    math: z.boolean().optional(),
    // A course cut from a larger work: files (as catalog.yaml lists them) whose headings move
    // up a level, and section headings to leave out.
    outline: z
      .strictObject({
        promote: z.array(RelativePath).min(1).optional(),
        omit: z.array(z.string().min(1)).min(1).optional(),
      })
      .optional(),
    // The source keeps figures, theorems and tables in ```latex fences (a paper built to PDF
    // too). They become Markdown; figures are drawn with `preamble`, a .tex file beside this
    // book.yaml holding the paper's own packages and styles.
    latex: z.strictObject({ preamble: RelativePath.optional() }).optional(),
    group: z
      .strictObject({
        guide: z.string().regex(/^[^/\\]+\.md$/, 'must be a staged Markdown file name'),
        names: z.record(z.string().min(1), z.number().int().nonnegative()).optional(),
        minutes: z.number().int().positive().optional(),
      })
      .optional(),
  })
  // Statements and captions keep their TeX between dollars; without math it shows raw.
  .refine((b) => b.latex === undefined || b.math === true, {
    error: 'latex needs math: true',
    path: ['latex'],
  })
  .refine(
    (b) =>
      b.original === undefined ||
      b.original.base !== undefined ||
      (b.original.match === 'catalog-file' && b.sourceUrl !== undefined),
    { error: 'original needs a base (or, for catalog-file, a sourceUrl)', path: ['original'] },
  );

const Roots = z.record(Slug, z.string().min(1));

export class CatalogLoader implements CatalogLoaderInterface {
  constructor(
    private readonly sourcesRoot: string,
    private readonly env: Readonly<Record<string, string | undefined>> = {},
    private readonly home: string = homedir(),
    /** What the reserved root `repo` means: this repository, for fixtures kept in it. */
    private readonly repoRoot: string = resolve(sourcesRoot, '../..'),
  ) {}

  async catalog(): Promise<SourceCatalog> {
    const raw = await this.#yaml('catalog.yaml');
    const file = CatalogFile.parse(raw);
    const books = Object.fromEntries(
      Object.entries(file.books).map(([slug, b]) => [
        slug,
        {
          manuscript: b.manuscript,
          include: b.include ?? [],
          exclude: b.exclude,
          ...(b.files === undefined ? {} : { files: b.files }),
          ...(b.audio === undefined ? {} : { audio: b.audio }),
        },
      ]),
    );
    return { books };
  }

  async stageEntry(bookSlug: string): Promise<StageEntry> {
    const book = (await this.catalog()).books[bookSlug];
    if (book === undefined) throw new RangeError(`${bookSlug} is not in catalog.yaml`);
    const roots = await this.#roots();
    return {
      bookSlug,
      manuscript: this.#resolve(book.manuscript, roots),
      include: book.include,
      exclude: book.exclude,
      ...(book.files === undefined ? {} : { files: book.files }),
      ...(book.audio === undefined ? {} : { audio: this.#resolve(book.audio, roots) }),
    };
  }

  async book(bookSlug: string): Promise<BookConfig> {
    const file = BookFile.parse(await this.#yaml(`${bookSlug}/book.yaml`));
    const r = file.rights;
    const rights: BookRights = {
      text: r.text,
      audio: r.audio,
      ...(r.textFullFrom === undefined ? {} : { textFullFrom: isoDate(r.textFullFrom) }),
      ...(r.audioFullFrom === undefined ? {} : { audioFullFrom: isoDate(r.audioFullFrom) }),
    };
    const sourceUrl =
      file.sourceUrl === undefined
        ? undefined
        : file.sourceUrl.endsWith('/')
          ? file.sourceUrl
          : `${file.sourceUrl}/`;
    const segmentation = file.segmentation && {
      ...(file.segmentation.minWords === undefined ? {} : { minWords: file.segmentation.minWords }),
      ...(file.segmentation.maxWords === undefined ? {} : { maxWords: file.segmentation.maxWords }),
    };
    return {
      title: file.title,
      ...(file.category === undefined ? {} : { category: file.category }),
      rights,
      // eslint-disable-next-line security/detect-non-literal-regexp -- from a reviewed, committed book.yaml.
      ...(file.audio === undefined ? {} : { audioKeyPattern: new RegExp(file.audio.keyPattern) }),
      ...(segmentation === undefined ? {} : { segmentation }),
      ...(file.group === undefined ? {} : { group: CatalogLoader.#group(file.group) }),
      ...(file.themes === undefined
        ? {}
        : {
            themes: file.themes.map((t) =>
              t.tags === undefined ? { title: t.title } : { title: t.title, tags: t.tags },
            ),
          }),
      ...(file.access === undefined ? {} : { access: { free: file.access.free } }),
      ...(file.listed === false ? { listed: false as const } : {}),
      ...(file.outline === undefined
        ? {}
        : {
            outline: {
              ...(file.outline.promote ? { promote: file.outline.promote } : {}),
              ...(file.outline.omit ? { omit: file.outline.omit } : {}),
            },
          }),
      ...(file.math === undefined ? {} : { math: file.math }),
      ...(file.latex === undefined
        ? {}
        : { latex: file.latex.preamble === undefined ? {} : { preamble: file.latex.preamble } }),
      ...(sourceUrl === undefined ? {} : { sourceUrl }),
      ...(file.book === undefined ? {} : { details: CatalogLoader.#details(file.book) }),
      ...(file.original === undefined
        ? {}
        : {
            original: {
              base: (file.original.base ?? sourceUrl) as string,
              match: file.original.match,
            },
          }),
    };
  }

  static #details(b: NonNullable<z.infer<typeof BookFile>['book']>): BookDetails {
    return {
      ...(b.isbn === undefined ? {} : { isbn: b.isbn }),
      ...(b.amazonUrl === undefined ? {} : { amazonUrl: b.amazonUrl }),
      ...(b.published === undefined ? {} : { published: b.published }),
      ...(b.blurb === undefined ? {} : { blurb: b.blurb }),
    };
  }

  static #group(g: NonNullable<z.infer<typeof BookFile>['group']>) {
    return {
      guide: g.guide,
      ...(g.names === undefined ? {} : { names: g.names }),
      ...(g.minutes === undefined ? {} : { minutes: g.minutes }),
    };
  }

  async #yaml(relative: string): Promise<unknown> {
    return parse(await readFile(confineToRoot(relative, this.sourcesRoot), 'utf8')) as unknown;
  }

  async #roots(): Promise<Record<string, string>> {
    let local: Record<string, string> = {};
    try {
      local = Roots.parse(await this.#yaml('roots.local.yaml'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    const fromEnv: [string, string][] = [];
    for (const [key, value] of Object.entries(this.env)) {
      if (!key.startsWith('ARCADIA_ROOT_') || !value) continue;
      fromEnv.push([key.slice('ARCADIA_ROOT_'.length).toLowerCase().replace(/_/g, '-'), value]);
    }
    if ('repo' in local || fromEnv.some(([name]) => name === 'repo')) {
      throw new RangeError('root "repo" is reserved: it is always this repository');
    }
    return { ...local, ...Object.fromEntries(fromEnv), repo: this.repoRoot };
  }

  #resolve(rooted: RootedPath, roots: Record<string, string>): string {
    const base = roots[rooted.root];
    if (base === undefined) {
      const variable = `ARCADIA_ROOT_${rooted.root.toUpperCase().replace(/-/g, '_')}`;
      throw new RangeError(
        `root "${rooted.root}" is not set on this machine: add it to content/sources/roots.local.yaml or set ${variable}`,
      );
    }
    return confineToRoot(rooted.path, base.replace(/^~(?=\/|$)/, this.home));
  }
}
