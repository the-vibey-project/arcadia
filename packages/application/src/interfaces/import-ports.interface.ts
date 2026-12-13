import type {
  AudioTrack,
  BookRights,
  Chapter,
  IsoDate,
  LatexFenceOptions,
  LatexFigure,
  LessonClip,
  LinkBases,
  OutlineRules,
  RightsDecision,
  SourceDocument,
} from '@arcadia/domain';

/** "Today" for rights dates; the composition root wires the real calendar. */
export interface ClockInterface {
  today(): IsoDate;
}

/** Reads one staged source (Markdown, DOCX, EPUB, LaTeX, PDF, Fountain) into sections. */
export interface SourceReaderInterface {
  read(sourcePath: string, bookSlug: string): Promise<SourceDocument>;
}

/** A chapter's audiobook track, and how much of it the rights allow anyone to hear. */
export interface ChapterAudio {
  readonly chapterId: string;
  readonly track: string;
  readonly durationSeconds: number;
  /** `0` while the audiobook is exclusive elsewhere and this chapter carries no sample. */
  readonly publishSeconds: number | 'full';
  /** Where each lesson is read in the track, cut to its rights; lessons allowed none are absent. */
  readonly clips: readonly LessonClip[];
}

/** The reviewed output: `content/generated/<book>/manifest.json` plus lesson files. */
/**
 * Which lessons anyone may read without Pro: the first chapter (the loss-leader sample,
 * the default) or all of them (the essay track, which is already public elsewhere).
 */
export interface BookAccess {
  readonly free: 'first-chapter' | 'all';
}

export interface BookManifest {
  readonly contract: 'arcadia.content-manifest/v1';
  readonly bookSlug: string;
  readonly title: string;
  readonly generatedOn: IsoDate;
  readonly rights: Pick<RightsDecision, 'text' | 'audio'>;
  readonly access: BookAccess;
  /** Kept in the manifest so the content-integrity test can re-check the 10% cap. */
  readonly stats: { readonly totalWords: number; readonly publishedWords: number };
  readonly chapters: readonly Chapter[];
  readonly audio: readonly ChapterAudio[];
}

export interface ManifestWriterInterface {
  write(manifest: BookManifest): Promise<void>;
}

/** How many of a book's figures were drawn this run, and how many were already drawn. */
export interface FigureRenderResult {
  readonly drawn: number;
  readonly reused: number;
}

/**
 * Draws a book's figures from their TeX, next to its lessons. A figure whose TeX is unchanged
 * keeps its drawing, so an import needs TeX installed only when a figure changes; a figure
 * no longer in the book loses its file.
 */
export interface FigureRendererInterface {
  render(bookSlug: string, figures: readonly LatexFigure[]): Promise<FigureRenderResult>;
}

export interface ImportBookRequest {
  readonly sourcePath: string;
  readonly bookSlug: string;
  readonly title: string;
  readonly rights: BookRights;
  /** Defaults to the first chapter free. */
  readonly access?: BookAccess;
  /** The staged audio index, and the file-name pattern that carries each chapter's key. */
  readonly audio?: { readonly tracks: readonly AudioTrack[]; readonly keyPattern?: RegExp };
  /** Where the source's relative links point once published (a repository's docs). */
  readonly links?: LinkBases;
  /** Headings to promote and sections to leave out, for a course cut from a larger work. */
  readonly outline?: OutlineRules;
  /** Turns the source's ```latex fences into Markdown and figures (a paper's TeX blocks). */
  readonly latex?: LatexFenceOptions;
}

export interface ImportBookResult {
  readonly bookSlug: string;
  readonly chapters: number;
  readonly lessons: number;
  readonly publishedWords: number;
  readonly totalWords: number;
  readonly audioChapters: number;
  readonly unmatchedTracks: readonly string[];
  readonly chaptersWithoutAudio: readonly string[];
  /** Present when the request reads ```latex fences. */
  readonly figures?: FigureRenderResult;
}

export interface ImportBookInterface {
  run(request: ImportBookRequest): Promise<ImportBookResult>;
}
