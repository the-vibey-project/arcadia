import type { BookRights, Theme } from '@arcadia/domain';
import type { BookAccess, StageEntry } from '@arcadia/application';

/** A folder on one of the named roots (`private-drive`, `git`), never an absolute path. */
export interface RootedPath {
  readonly root: string;
  readonly path: string;
}

export interface CatalogBook {
  readonly manuscript: RootedPath;
  readonly include: readonly string[];
  readonly exclude: readonly string[];
  /** An explicit, ordered list of paths inside `manuscript`, in place of include/exclude. */
  readonly files?: readonly string[];
  readonly audio?: RootedPath;
}

/** `content/sources/catalog.yaml`: the only places the importer may read from. */
export interface SourceCatalog {
  readonly books: Readonly<Record<string, CatalogBook>>;
}

/** `content/sources/<book>/book.yaml`, written by hand and reviewed like code. */
export interface BookConfig {
  readonly title: string;
  /** A category id from the site's config; the first category when left out. */
  readonly category?: string;
  readonly rights: BookRights;
  readonly audioKeyPattern?: RegExp;
  readonly segmentation?: { readonly minWords?: number; readonly maxWords?: number };
  /** The book's discussion guide, for small-group mode. */
  readonly group?: BookGroupConfig;
  /** Set for an essay collection: its themes, in order, become the course's chapters. */
  readonly themes?: readonly Theme[];
  /** Which lessons are free; the first chapter unless the book says otherwise. */
  readonly access?: BookAccess;
  /** false: kept off the home page and course lists (the demo course). */
  readonly listed?: false;
  /** The published URL of the manuscript folder (ending in `/`), to resolve its links. */
  readonly sourceUrl?: string;
  /** TeX between dollars renders as math in this book's lessons. */
  readonly math?: boolean;
  /** ```latex fences become Markdown; figures are drawn with the named preamble file. */
  readonly latex?: { readonly preamble?: string };
  /** Files (as catalog.yaml lists them) to promote a heading level, and sections to omit. */
  readonly outline?: { readonly promote?: readonly string[]; readonly omit?: readonly string[] };
  /** The published book behind the course: only what book.yaml says. */
  readonly details?: BookDetails;
  /** Where the lessons were published first; `base` is resolved (a docs base defaults to sourceUrl). */
  readonly original?: BookOriginal;
}

export interface BookDetails {
  readonly isbn?: string;
  readonly amazonUrl?: string;
  /** A year or YYYY-MM-DD. */
  readonly published?: string;
  readonly blurb?: string;
}

export interface BookOriginal {
  readonly base: string;
  readonly match: 'essay-file' | 'catalog-file';
}

export interface BookGroupConfig {
  /** The staged manuscript file that holds the guide, e.g. `36_workbook.md`. */
  readonly guide: string;
  /** Named readings in the guide ("Epilogue") and the course chapter index each means. */
  readonly names?: Readonly<Record<string, number>>;
  /** Minutes per meeting. */
  readonly minutes?: number;
}

export interface CatalogLoaderInterface {
  catalog(): Promise<SourceCatalog>;
  /** Resolves a book's rooted paths against this machine's roots, for `arcadia stage`. */
  stageEntry(bookSlug: string): Promise<StageEntry>;
  book(bookSlug: string): Promise<BookConfig>;
}
