// A book whose text is `excerpt` (an exclusive retail deal often allows only a ~10% sample
// anywhere else, free or paid) publishes at most a share of its words, and an excerpted
// audiobook only a short sample. This policy is the single place that rule lives, so the
// importer and the content-integrity test enforce the same cap. The site's config
// (rights.excerptFraction, rights.audioSampleSeconds) can change both.
import { onOrAfter, type IsoDate } from '../shared/iso-date';
import type {
  BookRights,
  ExcerptStrategy,
  LessonRights,
  LessonWords,
  RightsDecision,
  RightsPolicyInterface,
} from './interfaces/rights-policy.interface';

export const EXCERPT_FRACTION = 0.1;
/** About the length of a retail audiobook sample. */
export const AUDIO_SAMPLE_SECONDS = 300;

/** Every lesson gets an equal opening slice, so each study-guide page has a taste of the text. */
export class EvenSpreadExcerpts implements ExcerptStrategy {
  allocate(lessons: readonly LessonWords[], budget: number): number[] {
    const share = lessons.length === 0 ? 0 : Math.floor(budget / lessons.length);
    return lessons.map((lesson) => Math.min(lesson.words, share));
  }
}

export class RightsPolicy implements RightsPolicyInterface {
  readonly #excerpts: ExcerptStrategy;
  readonly #fraction: number;
  readonly #sampleSeconds: number;

  constructor(
    excerpts: ExcerptStrategy = new EvenSpreadExcerpts(),
    limits: { readonly excerptFraction?: number; readonly audioSampleSeconds?: number } = {},
  ) {
    this.#excerpts = excerpts;
    this.#fraction = limits.excerptFraction ?? EXCERPT_FRACTION;
    this.#sampleSeconds = limits.audioSampleSeconds ?? AUDIO_SAMPLE_SECONDS;
  }

  decide(rights: BookRights, lessons: readonly LessonWords[], today: IsoDate): RightsDecision {
    const text =
      rights.text === 'full' || (rights.textFullFrom && onOrAfter(today, rights.textFullFrom))
        ? 'full'
        : 'excerpt';
    const audio =
      rights.audio !== 'full' && rights.audioFullFrom && onOrAfter(today, rights.audioFullFrom)
        ? 'full'
        : rights.audio;

    const textWords = text === 'full' ? lessons.map((l) => l.words) : this.#excerptWords(lessons);

    const decided: LessonRights[] = lessons.map((lesson, i) => ({
      lessonId: lesson.id,
      textWords: textWords[i] as number,
      audioSeconds:
        audio === 'full' ? 'full' : audio === 'excerpt' && i === 0 ? this.#sampleSeconds : 0,
    }));
    return { text, audio, lessons: decided };
  }

  #excerptWords(lessons: readonly LessonWords[]): number[] {
    const total = lessons.reduce((sum, l) => sum + l.words, 0);
    const budget = Math.floor(total * this.#fraction);
    const allocation = this.#excerpts.allocate(lessons, budget);
    if (allocation.length !== lessons.length) {
      throw new RangeError('excerpt strategy must return one allocation per lesson');
    }
    const used = allocation.reduce((sum, n) => sum + n, 0);
    // The cap is a contract term, so a strategy that overspends is a bug, not a rounding issue.
    const outOfRange = allocation.some((n, i) => n < 0 || n > (lessons[i] as LessonWords).words);
    if (used > budget || outOfRange) {
      throw new RangeError(`excerpt strategy allocated ${used} words; the cap is ${budget}`);
    }
    return allocation;
  }
}
