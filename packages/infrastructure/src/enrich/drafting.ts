// What every way of drafting shares, whether it reaches Claude through the API or through
// Claude Code: the price table, the local estimates, the cache key, the message that carries
// the lesson, and the shape of each kind of answer. Sharing them means a draft made one way
// is reused by the cache the other way, and both print the same estimate.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { DeckDraft, LessonText, PracticeDraft } from '@arcadia/application';
import type { CourseworkOutline, QuizDraft } from '@arcadia/domain';
import {
  OUTLINE_PROMPT,
  OUTLINE_PROMPT_VERSION,
  QUIZ_PROMPT,
  QUIZ_PROMPT_VERSION,
} from './coursework-prompt';
import { DECK_PROMPT, DECK_PROMPT_VERSION, PROMPT_VERSION, SYSTEM_PROMPT } from './prompt';

export const DEFAULT_MODEL = 'claude-opus-5-5';
export const MAX_TOKENS = 16_000;
/** An assumption for the printed estimate: a typical draft with thinking. */
export const EXPECTED_OUTPUT_TOKENS = 3_000;
/** Room for a refusal that falls back to a dearer model. */
const HEADROOM = 1.25;
/** Characters per token, rounded down so the estimate errs high. */
const CHARS_PER_TOKEN = 3;

export interface ModelPrice {
  inputPerMTok: number;
  outputPerMTok: number;
}

/** US dollars per million tokens, which is also micro-dollars per token. */
export const MODEL_PRICES: Record<string, ModelPrice> = {
  'claude-opus-5-5': { inputPerMTok: 4, outputPerMTok: 20 },
  'claude-sonnet-5-5': { inputPerMTok: 2, outputPerMTok: 10 },
  'claude-haiku-5-5': { inputPerMTok: 0.1, outputPerMTok: 0.5 },
  'claude-opus-5': { inputPerMTok: 5, outputPerMTok: 25 },
};
export const DEAREST: ModelPrice = { inputPerMTok: 5, outputPerMTok: 25 };

/** The price of a model we can estimate for; anything else is refused before any call. */
export function priceOf(model: string): ModelPrice {
  const price = MODEL_PRICES[model];
  if (!price) throw new Error(`no price for model ${model}; add it to MODEL_PRICES first`);
  return price;
}

/**
 * Everything sent that grows with the item: the system prompt, the lesson and its context.
 * A prompt shorter than practice's still counts as long as it, so enrich and slides print the
 * estimates they always have; a longer one (coursework) counts in full, because Claude Code's
 * --max-budget-usd is this worst case and an undercount would stop a paid call midway.
 */
const inputTokens = (lesson: LessonText, { systemPrompt }: Estimated) =>
  Math.ceil(
    (Math.max(systemPrompt.length, SYSTEM_PROMPT.length) +
      lesson.body.length +
      (lesson.context?.length ?? 0)) /
      CHARS_PER_TOKEN,
  );

/** What an estimate needs from a kind of draft; a DraftSpec is one. Defaults: practice's. */
export interface Estimated {
  readonly systemPrompt: string;
  /** The answer's output limit (max_tokens, and so the worst case). Default MAX_TOKENS. */
  readonly maxTokens?: number;
  /** The output the printed estimate assumes. Default EXPECTED_OUTPUT_TOKENS. */
  readonly expectedOutputTokens?: number;
}

const PRACTICE_ESTIMATE: Estimated = { systemPrompt: SYSTEM_PROMPT };

export function worstCaseMicros(
  price: ModelPrice,
  lesson: LessonText,
  spec: Estimated = PRACTICE_ESTIMATE,
): number {
  const output = spec.maxTokens ?? MAX_TOKENS;
  return Math.ceil(
    HEADROOM * (inputTokens(lesson, spec) * price.inputPerMTok + output * price.outputPerMTok),
  );
}

export function expectedMicros(
  price: ModelPrice,
  lesson: LessonText,
  spec: Estimated = PRACTICE_ESTIMATE,
): number {
  const output = spec.expectedOutputTokens ?? EXPECTED_OUTPUT_TOKENS;
  return Math.ceil(inputTokens(lesson, spec) * price.inputPerMTok + output * price.outputPerMTok);
}

export function draftCacheKey(
  model: string,
  lesson: LessonText,
  version: string = PROMPT_VERSION,
): string {
  return createHash('sha256').update(`${version}\n${model}\n${lesson.body}`).digest('hex');
}

/**
 * The user turn: the lesson, its context when it has one (the course's other units), and on a
 * repair the problems the last draft had. The context is sent but never part of the cache key.
 */
export function lessonMessage(
  lesson: LessonText,
  problems: string[] | undefined,
  ask = 'Draft the practice for this lesson.',
  repairFor = 'this lesson',
): string {
  const context =
    lesson.context === undefined ? '' : `\n\n<context>\n${lesson.context}\n</context>`;
  const repair = problems
    ? `\n\nAn earlier draft for ${repairFor} had these problems. Write a new draft that has none of them:\n${problems.map((p) => `- ${p}`).join('\n')}`
    : '';
  return `<lesson title=${JSON.stringify(lesson.title)}>\n${lesson.body}\n</lesson>${context}\n\n${ask}${repair}`;
}

const Check = {
  prompt: z.string(),
  choices: z.array(z.string()),
  answer: z.number().int(),
  explain: z.string(),
};
/** The answer's shape; the limits (counts, lengths, quotes) are PracticePolicy's to check. */
export const PracticeOutput = z.strictObject({
  summary: z.string(),
  checks: z.array(z.strictObject(Check)),
  cards: z.array(z.strictObject({ front: z.string(), back: z.string(), quote: z.string() })),
  exam: z.array(z.strictObject({ ...Check, quote: z.string() })),
});

/** The deck a lesson's slides come from; DeckPolicy checks it covers the lesson. */
export const DeckOutput = z.strictObject({
  slides: z.array(
    z.strictObject({ title: z.string(), points: z.array(z.string()), section: z.string() }),
  ),
});

/**
 * One kind of draft: what to ask the model, the answer's shape (sent as its JSON schema), and
 * its cache version.
 */
export interface DraftSpec<D> extends Estimated {
  /** Part of every cache key: changing the prompt drafts afresh. */
  readonly version: string;
  readonly systemPrompt: string;
  /** The answer's shape. Without `parse`, the spec must write it `satisfies z.ZodType<D>`. */
  readonly schema: z.ZodType;
  /** Turns an answer that is not the draft itself (a wrapper, say) into one; throws if it cannot. */
  readonly parse?: (raw: unknown) => D;
  /** The request that closes the lesson message. */
  readonly ask: string;
  /** What a refused answer is called: "the answer was not valid <noun> JSON". Default practice. */
  readonly noun?: string;
  /** What a repair says the earlier draft was for. Default "this lesson". */
  readonly repairFor?: string;
}

/** Why a draft failed when its answer did not parse. */
export const notADraft = (spec: DraftSpec<unknown>) =>
  `the answer was not valid ${spec.noun ?? 'practice'} JSON`;

/** The draft in a model's answer, or null when the answer is not one. */
export function readDraft<D>(spec: DraftSpec<D>, raw: unknown): D | null {
  try {
    return spec.parse ? spec.parse(raw) : (spec.schema.parse(raw) as D);
  } catch {
    return null;
  }
}

export const PRACTICE_SPEC: DraftSpec<PracticeDraft> = {
  version: PROMPT_VERSION,
  systemPrompt: SYSTEM_PROMPT,
  schema: PracticeOutput satisfies z.ZodType<PracticeDraft>,
  ask: 'Draft the practice for this lesson.',
};

export const DECK_SPEC: DraftSpec<DeckDraft> = {
  version: DECK_PROMPT_VERSION,
  systemPrompt: DECK_PROMPT,
  schema: DeckOutput satisfies z.ZodType<DeckDraft>,
  ask: 'Make the slide deck for this lesson.',
};

/** A course outline: units of lessons in order, one assignment brief each (OutlinePolicy). */
export const OutlineOutput = z.strictObject({
  units: z.array(
    z.strictObject({
      week: z.number().int(),
      title: z.string(),
      lessons: z.array(z.string()),
      assignment: z.strictObject({ id: z.string(), title: z.string(), brief: z.string() }),
    }),
  ),
});

/**
 * An outline as the outline cache holds it. Drafts made before every assignment became a quiz
 * name a kind; it is read and dropped, so an old cache file still loads (its keys, made with an
 * older prompt version, never match again).
 */
export const OutlineDraftSchema: z.ZodType<CourseworkOutline> = z.strictObject({
  units: z.array(
    z.strictObject({
      week: z.number().int(),
      title: z.string(),
      lessons: z.array(z.string()),
      assignment: z
        .strictObject({
          id: z.string(),
          kind: z.enum(['written', 'code']).optional(),
          title: z.string(),
          brief: z.string(),
        })
        .transform(({ id, title, brief }) => ({ id, title, brief })),
    }),
  ),
});

const Question = z.strictObject({
  prompt: z.string(),
  choices: z.array(z.string()),
  answer: z.number().int(),
  quote: z.string(),
});

/**
 * The answer for one quiz. Structured outputs want every field, so the model writes "" for no
 * scenario; toQuiz drops it then.
 */
export const QuizOutput = z.strictObject({
  title: z.string(),
  hours: z.number(),
  scenario: z.string(),
  questions: z.array(Question),
});

/** A drafted quiz as stored (the quiz cache); a quiz with no scenario has no such key. */
export const QuizDraftSchema: z.ZodType<QuizDraft> = z
  .strictObject({
    kind: z.literal('quiz'),
    title: z.string(),
    hours: z.number(),
    scenario: z.string().optional(),
    questions: z.array(Question),
  })
  .transform(({ scenario, ...quiz }) => (scenario === undefined ? quiz : { ...quiz, scenario }));

function toQuiz(raw: unknown): QuizDraft {
  const { scenario, ...quiz } = QuizOutput.parse(raw);
  const trimmed = scenario.trim();
  return trimmed ? { kind: 'quiz', ...quiz, scenario: trimmed } : { kind: 'quiz', ...quiz };
}

export const OUTLINE_SPEC: DraftSpec<CourseworkOutline> = {
  version: OUTLINE_PROMPT_VERSION,
  systemPrompt: OUTLINE_PROMPT,
  schema: OutlineOutput satisfies z.ZodType<CourseworkOutline>,
  ask: 'Draft the course outline for this book.',
  noun: 'outline',
  // A 146-lesson book's outline alone runs to about 5k tokens before any thinking.
  maxTokens: 20_000,
  expectedOutputTokens: 6_000,
};

export const QUIZ_SPEC: DraftSpec<QuizDraft> = {
  version: QUIZ_PROMPT_VERSION,
  systemPrompt: QUIZ_PROMPT,
  schema: QuizOutput,
  parse: toQuiz,
  ask: "Draft the quiz this unit's brief describes.",
  noun: 'quiz',
  repairFor: "the unit's lessons",
  // Twelve questions with their choices and quotes run to about 3k tokens. Both routes think
  // (the API's adaptive thinking, Claude Code's --effort medium) and thinking counts as output:
  // against max_tokens on the API, against the --max-budget-usd this sets on Claude Code. A unit
  // can be some 30 lessons long, so leave the thinking room practice has (16k for ~2k of answer).
  maxTokens: 20_000,
  expectedOutputTokens: 6_000,
};
