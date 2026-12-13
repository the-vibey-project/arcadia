// The importer's composition root: the only place that builds concrete adapters, and the
// command surface the author (and the import.yml workflow) actually runs.
//
//   arcadia check                   validate catalog.yaml and every book.yaml, privacy guard included
//   arcadia stage <book...>|--all   copy allow-listed manuscripts in, index the audiobook
//   arcadia import <book...>|--all  segment, apply rights, align audio, write content/generated
//   arcadia audio <book...>|--all   narrate every lesson (the audiobook, else Kokoro) and
//       [--push <where>]          list them in media.json; --push uploads them to the media
//                                 bucket: local (the state `wrangler dev` reads), preview or
//                                 production (your wrangler login)
//   arcadia enrich <book>           draft missing practice with Claude: prints the estimate,
//       [--yes] [--max-usd N]     spends only with --yes, never past the cap (default $5);
//       [--model id] [--limit N]  drafts land in practice.yaml with reviewed: false. It runs
//       [--only id,id]            through Claude Code on its own login (--via claude-code,
//       [--via claude-code|api]   the default) or through the API with a key (--via api)
//   arcadia coursework <book>       draft the course's units and quizzes with Claude: the first run
//       [--yes] [--max-usd N]     drafts coursework-outline.yaml, the next one quiz per unit into
//       [--model id] [--via …]    course.yaml (reviewed: false); flags and spending as arcadia enrich
//   arcadia approve <book>          approve every unreviewed draft that still passes its checks:
//                                 practice, slide decks and quizzes; lists the rest
//   arcadia review <book>           a review screen on http://127.0.0.1:<port>/ to approve,
//       [--port N]                edit or drop drafts (default port 4321)
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  CheckCourse,
  BuildAudioSamples,
  DraftOutline,
  DraftQuizzes,
  DraftSlides,
  ReviewCoursework,
  type DeckDraft,
  type OutlineFactsSource,
  type DraftBook,
  EnrichBook,
  ImportBook,
  ReviewPractice,
  ImportStudyGuide,
  StageBook,
  type EnricherInterface,
  type ImportBookResult,
  type NarratorInterface,
  type StageBookResult,
} from '@arcadia/application';
import {
  ExcerptCutter,
  LatexFences,
  LessonClipPlanner,
  LinkRebaser,
  DeckPolicy,
  PracticePolicy,
  RightsPolicy,
  SegmentationPolicy,
  SourceCatalogPolicy,
  SourceOutline,
  StudyGuidePlanner,
  ThemedCollection,
  QuizPolicy,
  type CourseworkOutline,
  type QuizDraft,
  type LatexFenceOptions,
  type LinkBases,
  type OutlineRules,
  DEFAULT_SITE_CONFIG,
  type SiteConfig,
} from '@arcadia/domain';
import {
  CatalogLoader,
  CourseLoader,
  PracticeLoader,
  FfmpegAudioEncoder,
  FsEnrichCache,
  FsLessonSource,
  KokoroNarrator,
  FsGroupGuideWriter,
  FsManifestReader,
  FsMediaIndex,
  FsAudioCatalog,
  FsAudioIndex,
  FsManifestWriter,
  FsSourceStager,
  EssayCollectionReader,
  MarkdownReader,
  NodeCommandRunner,
  PandocReader,
  SourceReaderRouter,
  StudyGuideReader,
  SystemClock,
  TikzFigureRenderer,
  WranglerR2Uploader,
  YamlDeckStore,
  DeckDraftSchema,
  YamlPracticeStore,
  YamlCourseStore,
  YamlOutlineStore,
  PracticeSummaries,
  type BookConfig,
  type UploadTarget,
} from '@arcadia/infrastructure';
import {
  OutlineDraftSchema,
  QuizDraftSchema,
  createClaudeCodeEnricher,
  createClaudeEnricher,
  createDeckApiEnricher,
  createDeckEnricher,
  createOutlineApiEnricher,
  createOutlineEnricher,
  createQuizApiEnricher,
  createQuizEnricher,
} from '@arcadia/infrastructure/enrich';
import {
  BudgetGuard,
  PhaseRunner,
  confineToRoot,
  usdToMicros,
  type Phase,
  type PhaseResult,
} from '@arcadia/platform';
import { ReviewServer } from './review/review-server';
import { PrettierFormatter } from './prettier-formatter';

export interface Output {
  log(line: string): void;
  error(line: string): void;
}

/** How arcadia enrich reaches Claude: Claude Code's own login, or the API with a key. */
export type EnrichVia = 'claude-code' | 'api';
const VIAS: readonly EnrichVia[] = ['claude-code', 'api'];

/** What the composition root builds for real and tests replace. */
export interface LearnCliDeps {
  /** The model adapter for arcadia enrich; nothing is called until a run passes --yes. */
  enricher(model: string | undefined, via: EnrichVia): EnricherInterface;
  /** The model adapter for arcadia slides, the same way. */
  deckEnricher(model: string | undefined, via: EnrichVia): EnricherInterface<DeckDraft>;
  /** The model adapters for arcadia coursework: the outline, then each unit's quiz. */
  outlineEnricher(model: string | undefined, via: EnrichVia): EnricherInterface<CourseworkOutline>;
  quizEnricher(model: string | undefined, via: EnrichVia): EnricherInterface<QuizDraft>;
  /** Resolves when arcadia review should stop (Ctrl-C). */
  untilStopped(): Promise<void>;
  /** The site's settings (arcadia.config.ts), as main.ts loaded and checked them. */
  readonly site: SiteConfig;
}

const DEFAULT_DEPS: LearnCliDeps = {
  enricher: (model, via) =>
    via === 'api' ? createClaudeEnricher(model) : createClaudeCodeEnricher(model),
  deckEnricher: (model, via) =>
    via === 'api' ? createDeckApiEnricher(model) : createDeckEnricher(model),
  outlineEnricher: (model, via) =>
    via === 'api' ? createOutlineApiEnricher(model) : createOutlineEnricher(model),
  quizEnricher: (model, via) =>
    via === 'api' ? createQuizApiEnricher(model) : createQuizEnricher(model),
  untilStopped: () =>
    new Promise((resolve) => {
      process.once('SIGINT', () => {
        resolve();
      });
    }),
  site: DEFAULT_SITE_CONFIG,
};

const USAGE =
  'usage: arcadia check | arcadia stage|import <book...>|--all | arcadia audio <book...>|--all [--push local|preview|production] | arcadia enrich <book> [--yes] [--max-usd N] [--model id] [--limit N] [--only id,id] [--via claude-code|api] | arcadia slides <book> [same flags as enrich] | arcadia coursework <book> [same flags as enrich] | arcadia review <book> [--port N] | arcadia approve <book>';
const DEFAULT_CAP_USD = 5;
const DEFAULT_REVIEW_PORT = 4321;
const usd = (micros: number, places = 2) => `$${(micros / 1e6).toFixed(places)}`;
/** "1 lesson", "3 lessons", "2 quizzes". */
const plural = (noun: string, count: number) =>
  count === 1 ? noun : noun.endsWith('z') ? `${noun}zes` : `${noun}s`;
/** Media shares the private bucket (wrangler.jsonc): free samples go to anyone, the rest to Pro. */
const MEDIA_BUCKETS = {
  production: 'arcadia-premium',
  preview: 'arcadia-premium-preview',
} as const;
const n = (value: number) => value.toLocaleString('en-US');

interface EnrichOptions {
  slug: string;
  port: number;
  capUsd: number;
  via: EnrichVia;
  yes?: boolean;
  limit?: number;
  model?: string;
  only?: string[];
}

export class LearnCli {
  readonly #sources: string;
  readonly #generated: string;
  readonly #catalog: CatalogLoader;
  readonly #media: string;
  readonly #kokoro: string;
  readonly #web: string;
  readonly #wrangler: string;
  readonly #deps: LearnCliDeps;

  constructor(
    repoRoot: string,
    env: Readonly<Record<string, string | undefined>>,
    private readonly out: Output,
    deps: Partial<LearnCliDeps> = {},
  ) {
    this.#deps = { ...DEFAULT_DEPS, ...deps };
    this.#sources = join(repoRoot, 'content/sources');
    this.#generated = join(repoRoot, 'content/generated');
    this.#catalog = new CatalogLoader(this.#sources, env);
    // Public samples are served from the site's static assets; git ignores this folder.
    this.#media = join(repoRoot, 'apps/web/.media');
    this.#kokoro = join(repoRoot, 'tools/kokoro');
    this.#web = join(repoRoot, 'apps/web');
    this.#wrangler = join(repoRoot, 'node_modules/.bin/wrangler');
  }

  /** Returns the process exit code. */
  async main(argv: readonly string[]): Promise<number> {
    const { positionals, values } = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        all: { type: 'boolean', default: false },
        push: { type: 'string' },
        yes: { type: 'boolean', default: false },
        'max-usd': { type: 'string' },
        model: { type: 'string' },
        limit: { type: 'string' },
        only: { type: 'string' },
        via: { type: 'string' },
        port: { type: 'string' },
      },
    });
    const [command, ...books] = positionals;
    if (command === 'check') return this.#report(await this.#run(['catalog'], () => this.#check()));
    const enrichFlags = [
      values.yes,
      values['max-usd'],
      values.model,
      values.limit,
      values.only,
      values.via,
    ];
    const usesEnrichFlags = enrichFlags.some((v) => v !== undefined && v !== false);
    if (
      command === 'enrich' ||
      command === 'slides' ||
      command === 'coursework' ||
      command === 'review' ||
      command === 'approve'
    ) {
      const options = this.#bookOptions(command, books, values, usesEnrichFlags);
      if (!options) {
        this.out.error(USAGE);
        return 2;
      }
      try {
        switch (command) {
          case 'enrich':
            return await this.#enrich(options.slug, options);
          case 'slides':
            return await this.#slides(options.slug, options);
          case 'coursework':
            return await this.#coursework(options.slug, options);
          case 'approve':
            return await this.#approve(options.slug);
          default:
            return await this.#review(options.slug, options.port);
        }
      } catch (error) {
        this.out.error(
          `✘ ${options.slug}: ${error instanceof Error ? error.message : String(error)}`,
        );
        return 1;
      }
    }
    if (usesEnrichFlags || values.port !== undefined) {
      this.out.error(USAGE);
      return 2;
    }
    const commands: Record<string, (slug: string) => Promise<string>> = {
      stage: (slug) => this.#stage(slug),
      import: (slug) => this.#import(slug),
      audio: (slug) => this.#audio(slug, this.#uploadTarget(values.push)),
    };
    const work = command === undefined ? undefined : commands[command];
    const badPush = values.push !== undefined && command !== 'audio';
    if (!work || badPush || (books.length === 0) === !values.all) {
      this.out.error(USAGE);
      return 2;
    }
    const slugs = values.all ? Object.keys((await this.#catalog.catalog()).books) : books;
    return this.#report(await this.#run(slugs, work));
  }

  async #run(
    names: readonly string[],
    work: (name: string) => Promise<string>,
  ): Promise<PhaseResult<unknown>[]> {
    const phases: Phase<string>[] = names.map((name) => ({ name, run: () => work(name) }));
    return new PhaseRunner().runPhases(phases);
  }

  #report(results: readonly PhaseResult<unknown>[]): number {
    for (const r of results) {
      if (r.ok) this.out.log(`✔ ${r.name}: ${String(r.value)}`);
      else
        this.out.error(
          `✘ ${r.name}: ${r.error instanceof Error ? r.error.message : String(r.error)}`,
        );
    }
    return results.every((r) => r.ok) ? 0 : 1;
  }

  async #check(): Promise<string> {
    const { books } = await this.#catalog.catalog();
    const rooted = Object.values(books).flatMap((b) =>
      b.audio ? [b.manuscript, b.audio] : [b.manuscript],
    );
    // A curated file list is checked file by file, as staging will check it.
    const listed = Object.values(books).flatMap((b) =>
      (b.files ?? []).map((f) => `${b.manuscript.root}/${b.manuscript.path}/${f}`),
    );
    new SourceCatalogPolicy(this.#deps.site.sources.deniedFolders).assertAllowed([
      ...rooted.map((p) => `${p.root}/${p.path}`),
      ...listed,
    ]);
    const categories = this.#deps.site.categories.map((c) => c.id);
    for (const slug of Object.keys(books)) {
      const { category } = await this.#catalog.book(slug);
      if (category !== undefined && !categories.includes(category)) {
        throw new RangeError(
          `${slug}/book.yaml: category "${category}" is not in arcadia.config.ts (${categories.join(', ')})`,
        );
      }
    }
    const courses = await this.#checkCourses(Object.keys(books));
    return `${String(Object.keys(books).length)} book(s), every path allowed, every book.yaml valid, ${String(courses)} course.yaml checked`;
  }

  /**
   * Each book's course.yaml, if it has one: schema, references, hours, and every quiz its
   * coursework outline asks for, each in its week.
   */
  async #checkCourses(slugs: readonly string[]): Promise<number> {
    let checked = 0;
    const problems: string[] = [];
    for (const slug of slugs) {
      const course = await new CourseLoader(this.#sources).load(slug);
      if (!course) continue;
      const outline = await new YamlOutlineStore(this.#sources).load(slug);
      checked += 1;
      const manifest = await new FsManifestReader(this.#generated).read(slug);
      const practice = (await new PracticeLoader(this.#sources).load(slug)).filter(
        (p) => p.reviewed,
      );
      problems.push(
        ...new CheckCourse().run(
          slug,
          course,
          outline,
          manifest.chapters.flatMap((c) => c.lessons),
          {
            checks: practice.reduce((n, p) => n + p.checks.length, 0),
            cards: practice.reduce((n, p) => n + ('cards' in p ? p.cards.length : 0), 0),
            exam: practice.reduce((n, p) => n + ('exam' in p ? p.exam.length : 0), 0),
          },
        ),
      );
    }
    if (problems.length > 0) throw new Error(problems.join('\n'));
    return checked;
  }

  async #stage(slug: string): Promise<string> {
    const audioIndex = new FsAudioIndex(this.#sources);
    const stage = new StageBook(
      new FsSourceStager(this.#sources),
      new FsAudioCatalog(),
      audioIndex,
      new SourceCatalogPolicy(this.#deps.site.sources.deniedFolders),
    );
    const result: StageBookResult = await stage.run(await this.#catalog.stageEntry(slug));
    return `${String(result.files.length)} manuscript file(s) staged, ${String(result.tracks)} audio track(s) indexed`;
  }

  /** One book and the flags that belong to its command, or null when the call is malformed. */
  #bookOptions(
    command: 'enrich' | 'slides' | 'coursework' | 'review' | 'approve',
    books: readonly string[],
    values: {
      all?: boolean;
      yes?: boolean;
      push?: string;
      'max-usd'?: string;
      model?: string;
      limit?: string;
      only?: string;
      via?: string;
      port?: string;
    },
    usesEnrichFlags: boolean,
  ): EnrichOptions | null {
    const [slug] = books;
    if (slug === undefined || books.length !== 1 || values.all || values.push !== undefined)
      return null;
    if (command === 'approve') {
      if (usesEnrichFlags || values.port !== undefined) return null;
      return { slug, port: DEFAULT_REVIEW_PORT, capUsd: DEFAULT_CAP_USD, via: 'claude-code' };
    }
    if (command === 'review') {
      const port = values.port === undefined ? DEFAULT_REVIEW_PORT : Number(values.port);
      if (usesEnrichFlags || !Number.isInteger(port) || port < 0 || port > 65_535) return null;
      return { slug, port, capUsd: DEFAULT_CAP_USD, via: 'claude-code' };
    }
    if (values.port !== undefined) return null;
    const capUsd = values['max-usd'] === undefined ? DEFAULT_CAP_USD : Number(values['max-usd']);
    const limit = values.limit === undefined ? undefined : Number(values.limit);
    if (!(capUsd > 0) || !Number.isFinite(capUsd)) return null;
    if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) return null;
    const via = VIAS.find((v) => v === (values.via ?? 'claude-code'));
    if (!via) return null;
    return {
      slug,
      port: DEFAULT_REVIEW_PORT,
      capUsd,
      via,
      yes: values.yes === true,
      ...(limit === undefined ? {} : { limit }),
      model: values.model ?? this.#deps.site.drafting.defaultModel,
      ...(values.only === undefined ? {} : { only: values.only.split(',').map((id) => id.trim()) }),
    };
  }

  #enrich(slug: string, options: EnrichOptions): Promise<number> {
    const enricher = this.#deps.enricher(options.model, options.via);
    const book = new EnrichBook(
      new FsLessonSource(this.#generated),
      new YamlPracticeStore(this.#sources, new PrettierFormatter()),
      new FsEnrichCache(this.#sources),
      enricher,
      new PracticePolicy(),
    );
    return this.#draft(slug, options, book, enricher);
  }

  /** Drafts the slide decks a book is missing, the same way as practice. */
  #slides(slug: string, options: EnrichOptions): Promise<number> {
    const enricher = this.#deps.deckEnricher(options.model, options.via);
    const book = new DraftSlides(
      new FsLessonSource(this.#generated),
      new YamlDeckStore(this.#sources, new PrettierFormatter()),
      new FsEnrichCache(this.#sources, 'slides-cache.json', DeckDraftSchema),
      enricher,
    );
    return this.#draft(slug, options, book, enricher);
  }

  /**
   * Drafts a book's coursework: its outline first (coursework-outline.yaml, then a stop so the author
   * can read it), and on the next run one quiz per outlined unit into course.yaml, each checked
   * against its own unit's lessons. Quizzes run no code, so this works on any machine. The
   * outline stage, and its cache, are touched only while the book has no outline; quizzes keep
   * their own cache (quiz-cache.json), so no older cache is ever read as a quiz.
   */
  async #coursework(slug: string, options: EnrichOptions): Promise<number> {
    const lessons = new FsLessonSource(this.#generated);
    const outlines = new YamlOutlineStore(this.#sources, new PrettierFormatter());
    const courses = new YamlCourseStore(this.#sources, new PrettierFormatter());
    // The lesson ids in FsLessonSource order, the order OutlineSource lists them in.
    const facts: OutlineFactsSource = async (book) => ({
      book,
      lessonIds: (await lessons.lessons(book)).map((l) => l.lessonId),
    });
    let drafted = await outlines.load(slug);
    if (!drafted) {
      const outlineEnricher = this.#deps.outlineEnricher(options.model, options.via);
      const outline = new DraftOutline(
        lessons,
        new PracticeSummaries(this.#sources),
        outlines,
        courses,
        new FsEnrichCache(this.#sources, 'coursework-outline-cache.json', OutlineDraftSchema),
        outlineEnricher,
        facts,
      );
      if ((await outline.plan(slug, {})).todo.length === 0) {
        this.out.log(`${slug}: course.yaml already has coursework; nothing to draft`);
        return 0;
      }
      const exit = await this.#draft(slug, options, outline, outlineEnricher, 'item');
      drafted = await outlines.load(slug);
      if (drafted) this.#printOutline(slug, drafted);
      return exit;
    }
    const enricher = this.#deps.quizEnricher(options.model, options.via);
    const quizzes = new DraftQuizzes(
      lessons,
      new PracticeLoader(this.#sources),
      outlines,
      courses,
      new FsEnrichCache(this.#sources, 'quiz-cache.json', QuizDraftSchema),
      enricher,
      facts,
      new QuizPolicy(),
    );
    return this.#draft(slug, options, quizzes, enricher, 'quiz');
  }

  #printOutline(slug: string, outline: CourseworkOutline): void {
    this.out.log(`Outline drafted in content/sources/${slug}/coursework-outline.yaml:`);
    for (const { week, title, assignment: a } of outline.units) {
      this.out.log(`  week ${String(week)}, ${title}: ${a.id} ${a.title} — ${a.brief}`);
    }
    this.out.log('Edit it if you like, then run again to draft the quizzes.');
  }

  /** Estimate, then (with --yes) draft under the cap: shared by enrich, slides and coursework. */
  async #draft<D>(
    slug: string,
    options: EnrichOptions,
    enrich: DraftBook<D>,
    enricher: EnricherInterface<D>,
    noun = 'lesson',
  ): Promise<number> {
    const plan = await enrich.plan(slug, {
      ...(options.limit === undefined ? {} : { limit: options.limit }),
      ...(options.only === undefined ? {} : { only: options.only }),
    });
    if (plan.todo.length === 0) {
      this.out.log(`${slug}: nothing to draft`);
      return 0;
    }
    const cap = usdToMicros(options.capUsd);
    this.out.log(
      `${slug}: ${String(plan.todo.length)} ${plural(noun, plan.todo.length)} to draft (${String(plan.cached)} cached) with ${enricher.model}`,
    );
    this.out.log(
      `  expected ~${usd(plan.expectedMicros)}, at most ${usd(plan.worstCaseMicros)}; cap ${usd(cap)}`,
    );
    const largest = Math.max(...plan.todo.map((l) => enricher.worstCaseMicros(l)));
    if (plan.cached < plan.todo.length && largest > cap) {
      this.out.error(
        `cap ${usd(cap)} is below one ${noun}’s worst case (${usd(largest)}); raise --max-usd`,
      );
      return 1;
    }
    if (!options.yes) {
      this.out.log('  re-run with --yes to spend');
      return 0;
    }
    // One check before the first lesson, so a missing sign-in is one clear message, not a
    // failure per lesson.
    try {
      await enricher.ready();
    } catch (error) {
      this.out.error(error instanceof Error ? error.message : String(error));
      return 1;
    }
    const report = await enrich.run(plan, new BudgetGuard(cap), (line) => {
      this.out.log(line);
    });
    const complete = report.failed.length === 0 && report.skippedForBudget.length === 0;
    this.out.log(
      `${complete ? '✔' : '✘'} ${slug}: drafted ${String(report.drafted.length)}, reused ${String(report.reused.length)}, failed ${String(report.failed.length)}, skipped ${String(report.skippedForBudget.length)}; spent ${usd(report.spentMicros)} of ${usd(cap)}`,
    );
    return complete ? 0 : 1;
  }

  /**
   * Approves every unreviewed draft of a book, each re-checked first: practice against
   * PracticePolicy (ReviewPractice), decks against DeckPolicy, and quizzes against QuizPolicy
   * with their unit's lessons and those lessons' practice checks (ReviewCoursework). Anything
   * that fails stays unreviewed and is listed, as is any outlined quiz not drafted yet.
   */
  async #approve(slug: string): Promise<number> {
    const lessons = new FsLessonSource(this.#generated);
    const review = new ReviewPractice(
      lessons,
      new YamlPracticeStore(this.#sources, new PrettierFormatter()),
      new FsEnrichCache(this.#sources),
      new PracticePolicy(),
    );
    const refused: string[] = [];
    let practice = 0;
    for (const item of await review.queue(slug)) {
      const result = await review.approve(slug, item.lesson.lessonId);
      if (result.ok) practice++;
      else refused.push(`practice ${item.lesson.lessonId}: ${result.problems.join('; ')}`);
    }
    const decks = new YamlDeckStore(this.#sources, new PrettierFormatter());
    const texts = new Map((await lessons.lessons(slug)).map((l) => [l.lessonId, l.body]));
    const policy = new DeckPolicy();
    let slides = 0;
    for (const deck of (await decks.load(slug)).filter((d) => !d.reviewed)) {
      const body = texts.get(deck.lessonId);
      const problems = body === undefined ? ['no such lesson'] : policy.problems(deck.slides, body);
      if (problems.length === 0) {
        await decks.setReviewed(slug, deck.lessonId, true);
        slides++;
      } else refused.push(`slides ${deck.lessonId}: ${problems.join('; ')}`);
    }
    const coursework = this.#reviewCoursework(lessons);
    let assignments = 0;
    for (const item of await coursework.queue(slug)) {
      const result = await coursework.approve(slug, item.id);
      if (result.ok) assignments++;
      else refused.push(`assignment ${item.id}: ${result.problems.join('; ')}`);
    }
    const undrafted = await coursework.undrafted(slug);
    for (const line of refused) this.out.log(`  kept unreviewed: ${line}`);
    for (const id of undrafted) this.out.log(`  not drafted yet: ${id}`);
    const clean = refused.length === 0 && undrafted.length === 0;
    const notDrafted =
      undrafted.length === 0 ? '' : `, ${String(undrafted.length)} not drafted yet`;
    this.out.log(
      `${clean ? '✔' : '✘'} ${slug}: approved ${String(practice)} practice, ${String(slides)} slide deck(s) and ${String(assignments)} assignment(s); ${String(refused.length)} kept unreviewed${notDrafted}`,
    );
    return clean ? 0 : 1;
  }

  /** Quiz review, for arcadia approve and arcadia review alike. */
  #reviewCoursework(lessons: FsLessonSource): ReviewCoursework {
    return new ReviewCoursework(
      lessons,
      new PracticeLoader(this.#sources),
      new YamlCourseStore(this.#sources, new PrettierFormatter()),
      new YamlOutlineStore(this.#sources, new PrettierFormatter()),
      new FsEnrichCache(this.#sources, 'quiz-cache.json', QuizDraftSchema),
      new QuizPolicy(),
    );
  }

  async #review(slug: string, port: number): Promise<number> {
    const lessons = new FsLessonSource(this.#generated);
    const review = new ReviewPractice(
      lessons,
      new YamlPracticeStore(this.#sources, new PrettierFormatter()),
      new FsEnrichCache(this.#sources),
      new PracticePolicy(),
    );
    const token = randomBytes(32).toString('hex');
    const running = await new ReviewServer(
      review,
      this.#reviewCoursework(lessons),
      slug,
      token,
    ).listen(port);
    this.out.log(`Review ${slug} at ${running.url}`);
    this.out.log('Press Ctrl-C to stop.');
    await this.#deps.untilStopped();
    await running.close();
    this.out.log('Review closed.');
    return 0;
  }

  #uploadTarget(push: string | undefined): UploadTarget | undefined {
    if (push === undefined) return undefined;
    if (push === 'production' || push === 'preview')
      return { kind: 'remote', bucket: MEDIA_BUCKETS[push] };
    if (push === 'local') {
      const persistTo = join(this.#web, '.wrangler/state');
      return { kind: 'local', bucket: MEDIA_BUCKETS.production, persistTo };
    }
    throw new Error(`--push must be local, preview or production, not ${push}`);
  }

  /** A narrator that prints a line per lesson it speaks: a whole book takes a while. */
  #loudly(narrator: NarratorInterface): NarratorInterface {
    return {
      narrate: async (job) => {
        const seconds = await narrator.narrate(job);
        this.out.log(`spoke ${job.lesson.lessonId} (${(seconds / 60).toFixed(1)} min)`);
        return seconds;
      },
    };
  }

  /**
   * Narration for every lesson: the audiobook's stretch where it covers the lesson, Kokoro
   * (tools/kokoro) otherwise. Free and Pro lessons alike; the media route gates Pro audio.
   */
  async #audio(slug: string, push: UploadTarget | undefined): Promise<string> {
    const audioDir = (await this.#catalog.stageEntry(slug)).audio;
    const manifest = await new FsManifestReader(this.#generated).read(slug);
    const media = this.#media;
    const runner = new NodeCommandRunner();
    const encoder = new FfmpegAudioEncoder(runner);
    const samples = new BuildAudioSamples(
      encoder,
      {
        samplePath: (lessonId) => confineToRoot(`${lessonId}.m4a`, media),
        trackPath: (track) => {
          if (audioDir === undefined) throw new Error(`${slug} has no audiobook in the catalog`);
          return confineToRoot(track, audioDir);
        },
      },
      this.#loudly(
        new KokoroNarrator(runner, encoder, this.#kokoro, this.#deps.site.narration.voice),
      ),
    );
    const result = await samples.run({
      bookSlug: slug,
      chapters: manifest.chapters,
      audio: manifest.audio,
      texts: await new FsLessonSource(this.#generated).lessons(slug),
      allFree: manifest.access?.free === 'all',
    });
    await new FsMediaIndex(this.#generated).write(slug, result.written);
    if (push) {
      const uploader = new WranglerR2Uploader(runner, push, this.#wrangler);
      for (const sample of result.written) await uploader.put(sample.key, sample.path);
    }
    const pushed = push ? `, uploaded to ${push.bucket} (${push.kind})` : '';
    const fromBook = result.written.length - result.narrated.length;
    const missing = result.skipped.length > 0 ? `; no text for ${result.skipped.join(', ')}` : '';
    return `${String(result.written.length)} lesson narration(s): ${String(fromBook)} from the audiobook, ${String(result.narrated.length)} spoken by Kokoro${pushed}${missing}`;
  }

  /**
   * Link bases for a book published from a repository: its folder's URL, and for a curated
   * file list, each staged file's own folder by its key (StageBook names the files, so the
   * keys here always match the staged ones).
   */
  async #links(slug: string, base: string): Promise<LinkBases> {
    const files = (await this.#catalog.catalog()).books[slug]?.files;
    if (files === undefined) return { base };
    const folder = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);
    const byKey = Object.fromEntries(
      StageBook.ordered(files).map(({ from, to }) => [
        to.slice(0, to.indexOf('_')),
        new URL(folder(from), base).href,
      ]),
    );
    return { base, byKey };
  }

  /** book.yaml's outline, with promoted files named by their staged keys. */
  async #outline(slug: string, outline: NonNullable<BookConfig['outline']>): Promise<OutlineRules> {
    const files = (await this.#catalog.catalog()).books[slug]?.files ?? [];
    const keys = new Map(
      StageBook.ordered(files).map(({ from, to }) => [from, to.slice(0, to.indexOf('_'))]),
    );
    const promoteKeys = (outline.promote ?? []).map((path) => {
      const key = keys.get(path);
      if (key === undefined)
        throw new RangeError(
          `${slug}: outline.promote names ${path}, which catalog.yaml's files list does not`,
        );
      return key;
    });
    return {
      ...(promoteKeys.length ? { promoteKeys } : {}),
      ...(outline.omit ? { omit: outline.omit } : {}),
    };
  }

  /**
   * How lessons reach their figures: FsManifestWriter puts each lesson two folders down
   * (lessons/<chapter>/<lesson>.md) and the renderer puts figures in <book>/figures/.
   */
  async #latex(slug: string, latex: NonNullable<BookConfig['latex']>): Promise<LatexFenceOptions> {
    const preamble =
      latex.preamble === undefined
        ? undefined
        : await readFile(confineToRoot(latex.preamble, join(this.#sources, slug)), 'utf8');
    return { figureBase: '../../figures/', ...(preamble === undefined ? {} : { preamble }) };
  }

  async #import(slug: string): Promise<string> {
    const book = await this.#catalog.book(slug);
    const tracks = await new FsAudioIndex(this.#sources).read(slug);
    // An essay collection is arranged by theme; a book is read chapter file by chapter file.
    const reader = book.themes
      ? new EssayCollectionReader(new ThemedCollection(book.themes))
      : new SourceReaderRouter(new MarkdownReader(), new PandocReader(new NodeCommandRunner()));
    const importer = new ImportBook(
      reader,
      new FsManifestWriter(this.#generated),
      new SystemClock(),
      new SegmentationPolicy(book.segmentation ?? {}),
      new RightsPolicy(undefined, this.#deps.site.rights),
      new ExcerptCutter(),
      new LessonClipPlanner(),
      new LinkRebaser(),
      new SourceOutline(),
      new LatexFences(),
      new TikzFigureRenderer(new NodeCommandRunner(), this.#generated),
    );
    const audio =
      tracks === undefined
        ? {}
        : {
            audio: {
              tracks,
              ...(book.audioKeyPattern ? { keyPattern: book.audioKeyPattern } : {}),
            },
          };
    const r: ImportBookResult = await importer.run({
      sourcePath: join(this.#sources, slug, 'manuscript'),
      bookSlug: slug,
      title: book.title,
      rights: book.rights,
      ...(book.access ? { access: book.access } : {}),
      ...(book.sourceUrl ? { links: await this.#links(slug, book.sourceUrl) } : {}),
      ...(book.outline ? { outline: await this.#outline(slug, book.outline) } : {}),
      ...(book.latex ? { latex: await this.#latex(slug, book.latex) } : {}),
      ...audio,
    });
    const share = r.totalWords === 0 ? 0 : (100 * r.publishedWords) / r.totalWords;
    const lines = [
      `${String(r.chapters)} chapters, ${String(r.lessons)} lessons; ${n(r.publishedWords)} of ${n(r.totalWords)} words published (${share.toFixed(1)}%)`,
      `${String(r.audioChapters)} chapter(s) with audio`,
    ];
    if (r.figures) {
      lines.push(
        `figures: ${String(r.figures.drawn)} drawn, ${String(r.figures.reused)} unchanged`,
      );
    }
    if (r.chaptersWithoutAudio.length) lines.push(`no audio: ${r.chaptersWithoutAudio.join(', ')}`);
    if (r.unmatchedTracks.length)
      lines.push(`tracks with no chapter: ${r.unmatchedTracks.join(', ')}`);
    if (book.group) lines.push(...(await this.#group(slug, book.rights, book.group)));
    return lines.join('\n    ');
  }

  async #group(
    slug: string,
    rights: BookConfig['rights'],
    group: NonNullable<BookConfig['group']>,
  ): Promise<string[]> {
    const manifest = await new FsManifestReader(this.#generated).read(slug);
    const guide = new ImportStudyGuide(
      new StudyGuideReader(),
      new FsGroupGuideWriter(this.#generated),
      new SystemClock(),
      new StudyGuidePlanner({
        ...(group.names ? { names: group.names } : {}),
        ...(group.minutes ? { minutes: group.minutes } : {}),
      }),
    );
    const g = await guide.run({
      bookSlug: slug,
      guidePath: confineToRoot(group.guide, join(this.#sources, slug, 'manuscript')),
      chapters: manifest.chapters,
      rights,
    });
    const lines = [
      `group guide: ${String(g.sessions)} session(s), ${g.textIncluded ? 'with the guide text' : 'structure only (text is excerpt-only)'}`,
    ];
    if (g.unresolved.length) lines.push(`unresolved readings: ${g.unresolved.join(', ')}`);
    return lines;
  }
}
