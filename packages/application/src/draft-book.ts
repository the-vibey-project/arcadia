// Drafts what a book is missing, one lesson at a time, under a spending cap, for any kind of
// draft (practice, slides: DraftKindInterface). Each draft is cached and then written the
// moment it passes its checks, so a run that stops partway (out of budget, interrupted, one
// lesson failing, a store refusing a draft) keeps everything already paid for; the cache makes
// a re-run free for any lesson whose text, model and prompt have not changed. A check or a
// write that throws fails that lesson only.
import type {
  DraftKindInterface,
  EnrichCacheInterface,
  EnricherInterface,
  LessonSourceInterface,
  LessonText,
  SpendingCapInterface,
} from './interfaces/enrich-ports.interface';

export interface EnrichPlan {
  bookSlug: string;
  /** Lessons with no practice entry, in manifest order. */
  todo: LessonText[];
  /** How many of `todo` the cache already answers, at no cost. */
  cached: number;
  expectedMicros: number;
  worstCaseMicros: number;
}

export interface EnrichReport {
  drafted: string[];
  reused: string[];
  failed: { lessonId: string; reason: string }[];
  skippedForBudget: string[];
  spentMicros: number;
}

type Attempt<D> =
  { kind: 'ok'; draft: D } | { kind: 'failed'; reason: string } | { kind: 'budget' };

const dollars = (micros: number) => '$' + (micros / 1e6).toFixed(4);

export class DraftBook<D> {
  constructor(
    private readonly lessons: LessonSourceInterface,
    private readonly kind: DraftKindInterface<D>,
    private readonly cache: EnrichCacheInterface<D>,
    private readonly enricher: EnricherInterface<D>,
  ) {}

  async plan(bookSlug: string, opts: { limit?: number; only?: string[] }): Promise<EnrichPlan> {
    const done = await this.kind.done(bookSlug);
    let todo = (await this.lessons.lessons(bookSlug)).filter((l) => !done.has(l.lessonId));
    if (opts.only) {
      const only = new Set(opts.only);
      todo = todo.filter((l) => only.has(l.lessonId));
    }
    if (opts.limit !== undefined) todo = todo.slice(0, opts.limit);
    const plan: EnrichPlan = { bookSlug, todo, cached: 0, expectedMicros: 0, worstCaseMicros: 0 };
    for (const lesson of todo) {
      if (await this.#cached(bookSlug, lesson)) {
        plan.cached++;
      } else {
        plan.expectedMicros += this.enricher.expectedMicros(lesson);
        plan.worstCaseMicros += this.enricher.worstCaseMicros(lesson);
      }
    }
    return plan;
  }

  async run(
    plan: EnrichPlan,
    cap: SpendingCapInterface,
    log: (line: string) => void,
  ): Promise<EnrichReport> {
    const report: EnrichReport = {
      drafted: [],
      reused: [],
      failed: [],
      skippedForBudget: [],
      spentMicros: 0,
    };
    const start = cap.spentMicros;
    let outOfBudget = false;
    for (const lesson of plan.todo) {
      const hit = await this.#cached(plan.bookSlug, lesson);
      if (hit) {
        if (await this.#save(plan.bookSlug, lesson.lessonId, hit, report, log)) {
          report.reused.push(lesson.lessonId);
          log(`reused ${lesson.lessonId} (cached)`);
        }
        continue;
      }
      const spentBefore = cap.spentMicros;
      const result: Attempt<D> = outOfBudget ? { kind: 'budget' } : await this.#draft(lesson, cap);
      if (result.kind === 'budget') {
        outOfBudget = true;
        report.skippedForBudget.push(lesson.lessonId);
        log(`skipped ${lesson.lessonId}: over budget`);
      } else if (result.kind === 'failed') {
        report.failed.push({ lessonId: lesson.lessonId, reason: result.reason });
        log(`failed ${lesson.lessonId}: ${result.reason}`);
      } else {
        // Cached first: a draft the store then refuses is still paid for and kept.
        await this.cache.put(
          plan.bookSlug,
          lesson.lessonId,
          this.enricher.cacheKey(lesson),
          result.draft,
        );
        if (await this.#save(plan.bookSlug, lesson.lessonId, result.draft, report, log)) {
          report.drafted.push(lesson.lessonId);
          log(`drafted ${lesson.lessonId} (${dollars(cap.spentMicros - spentBefore)})`);
        }
      }
    }
    report.spentMicros = cap.spentMicros - start;
    return report;
  }

  /** One call, then at most one repair that is told what was wrong. */
  async #draft(lesson: LessonText, cap: SpendingCapInterface): Promise<Attempt<D>> {
    let problems: string[] = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      const hold = cap.reserve(this.enricher.worstCaseMicros(lesson));
      if (!hold) return { kind: 'budget' };
      let outcome;
      try {
        outcome = await this.enricher.draft(lesson, attempt === 0 ? undefined : problems);
      } catch (error) {
        cap.release(hold);
        return { kind: 'failed', reason: (error as Error).message };
      }
      cap.settle(hold, outcome.costMicros);
      if (outcome.kind === 'failed') return { kind: 'failed', reason: outcome.reason };
      try {
        problems = await this.kind.problems(lesson, outcome.draft);
      } catch (error) {
        return { kind: 'failed', reason: (error as Error).message };
      }
      if (problems.length === 0) return { kind: 'ok', draft: outcome.draft };
    }
    return { kind: 'failed', reason: problems.join('; ') };
  }

  /** Writes a draft; a store that refuses it fails this lesson only. */
  async #save(
    bookSlug: string,
    lessonId: string,
    draft: D,
    report: EnrichReport,
    log: (line: string) => void,
  ): Promise<boolean> {
    try {
      await this.kind.save(bookSlug, lessonId, draft);
      return true;
    } catch (error) {
      const reason = (error as Error).message;
      report.failed.push({ lessonId, reason });
      log(`failed ${lessonId}: ${reason}`);
      return false;
    }
  }

  #cached(bookSlug: string, lesson: LessonText): Promise<D | null> {
    return this.cache.get(bookSlug, lesson.lessonId, this.enricher.cacheKey(lesson));
  }
}
