// Use case: one staged source becomes one reviewed course manifest.
// Port -> domain -> port: read the source, segment it, apply the rights cap, write.
// Enrichment (quizzes, flashcards) is a later phase behind its own port.
import {
  AudioAligner,
  ExcerptCutter,
  LatexFences,
  LessonClipPlanner,
  LinkRebaser,
  RightsPolicy,
  SegmentationPolicy,
  SourceOutline,
  type Chapter,
  type LatexFencesInterface,
  type LatexFigure,
  type LessonClipPlannerInterface,
  type LinkRebaserInterface,
  type RightsDecision,
  type RightsPolicyInterface,
  type SegmentationPolicyInterface,
  type SourceOutlineInterface,
} from '@arcadia/domain';
import type {
  BookManifest,
  ChapterAudio,
  ClockInterface,
  FigureRendererInterface,
  FigureRenderResult,
  ImportBookInterface,
  ImportBookRequest,
  ImportBookResult,
  ManifestWriterInterface,
  SourceReaderInterface,
} from './interfaces/import-ports.interface';

export class ImportBook implements ImportBookInterface {
  constructor(
    private readonly reader: SourceReaderInterface,
    private readonly writer: ManifestWriterInterface,
    private readonly clock: ClockInterface,
    private readonly segmentation: SegmentationPolicyInterface = new SegmentationPolicy(),
    private readonly rightsPolicy: RightsPolicyInterface = new RightsPolicy(),
    private readonly cutter: ExcerptCutter = new ExcerptCutter(),
    private readonly clips: LessonClipPlannerInterface = new LessonClipPlanner(),
    private readonly linkRebaser: LinkRebaserInterface = new LinkRebaser(),
    private readonly outline: SourceOutlineInterface = new SourceOutline(),
    private readonly latexFences: LatexFencesInterface = new LatexFences(),
    private readonly figureRenderer?: FigureRendererInterface,
  ) {}

  async run(request: ImportBookRequest): Promise<ImportBookResult> {
    const today = this.clock.today();
    const source = await this.reader.read(request.sourcePath, request.bookSlug);
    const linked = request.links ? this.linkRebaser.rebase(source, request.links) : source;
    // Before the outline cuts anything: the source numbers its figures across the whole.
    const fenced = request.latex
      ? this.latexFences.apply(linked, request.latex)
      : { document: linked, figures: [] };
    const document = request.outline
      ? this.outline.apply(fenced.document, request.outline)
      : fenced.document;
    const chapters = this.segmentation.segment(document);
    const lessons = chapters.flatMap((c) => c.lessons);
    const decision = this.rightsPolicy.decide(request.rights, lessons, today);
    const allowed = new Map(decision.lessons.map((l) => [l.lessonId, l.textWords]));

    // Excerpt-only books ship each lesson cut to its share of the 10% budget.
    const published: Chapter[] = chapters.map((chapter) => ({
      ...chapter,
      lessons: chapter.lessons.map((lesson) => {
        const words = allowed.get(lesson.id) as number;
        if (decision.text === 'full') return lesson;
        // Reading time shrinks with the cut, at the same pace segmentation assumed.
        const minutes = Math.max(
          1,
          Math.ceil((lesson.minutes * words) / Math.max(1, lesson.words)),
        );
        return { ...lesson, body: this.cutter.cut(lesson.body, words), words, minutes };
      }),
    }));

    const alignment = new AudioAligner(request.audio?.keyPattern).align(
      chapters,
      request.audio?.tracks ?? [],
    );
    const audioRights = new Map(decision.lessons.map((l) => [l.lessonId, l.audioSeconds]));
    const audio = alignment.matched.map((match) => {
      const chapter = chapters.find((c) => c.id === match.chapterId) as Chapter;
      // Placed by the manuscript's words (`chapters`, before the excerpt cut), since the
      // narrator reads the whole text whatever share of it the site publishes.
      const clips = this.clips.plan(
        match.durationSeconds,
        chapter.lessons.map((l) => ({
          id: l.id,
          words: l.words,
          audioSeconds: audioRights.get(l.id) as number | 'full',
        })),
      );
      const publishSeconds = ImportBook.#publishSeconds(chapter, match, decision);
      return { ...match, publishSeconds, clips };
    });

    const sum = (list: readonly { words: number }[]) => list.reduce((n, l) => n + l.words, 0);
    const stats = {
      totalWords: sum(lessons),
      publishedWords: sum(published.flatMap((c) => c.lessons)),
    };
    const manifest: BookManifest = {
      contract: 'arcadia.content-manifest/v1',
      bookSlug: chapters[0]?.id.split('/')[0] ?? request.bookSlug,
      title: request.title,
      generatedOn: today,
      rights: { text: decision.text, audio: decision.audio },
      access: request.access ?? { free: 'first-chapter' },
      stats,
      chapters: published,
      audio,
    };
    // Drawn before the lessons are written, so a figure that fails leaves the old import.
    const figures =
      request.latex === undefined
        ? undefined
        : await this.#draw(
            manifest.bookSlug,
            this.latexFences.referenced(document, fenced.figures),
          );
    await this.writer.write(manifest);

    return {
      bookSlug: manifest.bookSlug,
      chapters: published.length,
      lessons: lessons.length,
      ...stats,
      audioChapters: audio.length,
      unmatchedTracks: alignment.unmatchedTracks,
      chaptersWithoutAudio: alignment.chaptersWithoutAudio,
      ...(figures === undefined ? {} : { figures }),
    };
  }

  async #draw(bookSlug: string, figures: readonly LatexFigure[]): Promise<FigureRenderResult> {
    if (this.figureRenderer !== undefined) return this.figureRenderer.render(bookSlug, figures);
    if (figures.length === 0) return { drawn: 0, reused: 0 };
    throw new Error(`${bookSlug}: ${String(figures.length)} figure(s) to draw and no renderer`);
  }

  /** The chapter's share of the book's audio rights, never longer than the track. */
  static #publishSeconds(
    chapter: Chapter,
    match: { durationSeconds: number },
    decision: RightsDecision,
  ): ChapterAudio['publishSeconds'] {
    if (decision.audio === 'full') return 'full';
    const ids = new Set(chapter.lessons.map((l) => l.id));
    const seconds = decision.lessons
      .filter((l) => ids.has(l.lessonId))
      .reduce((n, l) => n + (l.audioSeconds as number), 0);
    return Math.min(seconds, Math.floor(match.durationSeconds));
  }
}
