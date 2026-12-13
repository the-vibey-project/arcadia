import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { describe, expect, it } from 'vitest';
import type { LessonText, PracticeDraft } from '@arcadia/application';
import {
  CHOICES,
  MAX_LENGTH_TELL_SHARE,
  MAX_QUESTIONS,
  MAX_QUIZ_HOURS,
  MAX_SCENARIO_WORDS,
  MIN_QUESTIONS,
  MIN_QUIZ_HOURS,
  MIN_QUOTE_WORDS,
  type QuizDraft,
} from '@arcadia/domain';
import {
  ClaudeCodeEnricher,
  ClaudeEnricher,
  NodeClaudeCli,
  SYSTEM_PROMPT,
  createClaudeCodeEnricher,
  createDeckApiEnricher,
  createDeckEnricher,
  createOutlineApiEnricher,
  createOutlineEnricher,
  createQuizApiEnricher,
  createQuizEnricher,
  DECK_PROMPT,
  DECK_SPEC,
  draftCacheKey,
  lessonMessage,
  MAX_TOKENS,
  OUTLINE_PROMPT,
  OUTLINE_PROMPT_VERSION,
  OUTLINE_SPEC,
  OutlineDraftSchema,
  OutlineOutput,
  PLAUSIBLE_WRONG_CHOICES,
  PRACTICE_SPEC,
  QUIZ_PROMPT,
  QUIZ_PROMPT_VERSION,
  QUIZ_SPEC,
  QUOTE_EXACTLY,
  QuizDraftSchema,
  QuizOutput,
  priceOf,
  worstCaseMicros,
  expectedMicros,
} from '../src/enrich';
import type { ClaudeCliInterface, CliResult } from '../src/enrich/interfaces/claude-cli.interface';
import type {
  DraftResponse,
  MessagesClientInterface,
} from '../src/enrich/interfaces/messages-client.interface';

const lesson: LessonText = { lessonId: 'b/one/start', title: 'Start', body: 'Grace first.' };

const draft: PracticeDraft = {
  summary: 'Grace first.',
  checks: [{ prompt: 'Which?', choices: ['A', 'B'], answer: 0, explain: 'A.' }],
  cards: [{ front: 'F', back: 'B', quote: 'Grace first.' }],
  exam: [{ prompt: 'Why?', choices: ['A', 'B'], answer: 1, explain: 'B.', quote: 'Grace first.' }],
};

const result = (over: Record<string, unknown> = {}): CliResult => ({
  code: 0,
  stderr: '',
  stdout: JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: false,
    total_cost_usd: 0.0451,
    result: JSON.stringify(draft),
    structured_output: draft,
    ...over,
  }),
});

class FakeCli implements ClaudeCliInterface {
  calls: { args: readonly string[]; stdin: string }[] = [];
  constructor(private readonly answer: CliResult | Error) {}
  run(args: readonly string[], stdin: string): Promise<CliResult> {
    this.calls.push({ args, stdin });
    return this.answer instanceof Error
      ? Promise.reject(this.answer)
      : Promise.resolve(this.answer);
  }
}

const flag = (args: readonly string[], name: string) => args[args.indexOf(name) + 1];

describe('ClaudeCodeEnricher', () => {
  it('runs claude -p with no tools, the answer schema and a spending limit', async () => {
    const cli = new FakeCli(result());
    const enricher = new ClaudeCodeEnricher(cli);
    await enricher.draft(lesson, ['card 1: quote is not in the lesson']);
    const [call] = cli.calls;
    const args = call?.args ?? [];
    expect(args[0]).toBe('-p');
    expect(flag(args, '--output-format')).toBe('json');
    expect(flag(args, '--tools')).toBe('');
    expect(flag(args, '--setting-sources')).toBe('');
    expect(flag(args, '--model')).toBe('claude-opus-5-5');
    expect(flag(args, '--effort')).toBe('medium');
    expect(flag(args, '--system-prompt')).toBe(SYSTEM_PROMPT);
    expect(flag(args, '--max-budget-usd')).toBe(
      (enricher.worstCaseMicros(lesson) / 1e6).toFixed(4),
    );
    expect(args).toEqual(
      expect.arrayContaining([
        '--no-session-persistence',
        '--strict-mcp-config',
        '--disable-slash-commands',
      ]),
    );
    expect(JSON.parse(flag(args, '--json-schema') ?? '')).toMatchObject({ type: 'object' });
    expect(args).not.toContain('--bare');
    expect(call?.stdin).toContain('<lesson title="Start">');
    expect(call?.stdin).toContain('card 1: quote is not in the lesson');
  });

  it('maps the structured answer and its reported cost', async () => {
    expect(await new ClaudeCodeEnricher(new FakeCli(result())).draft(lesson)).toEqual({
      kind: 'draft',
      draft,
      costMicros: 45_100,
    });
  });

  it('estimates and caches exactly as the API route does', () => {
    const viaCode = new ClaudeCodeEnricher(new FakeCli(result()), 'claude-sonnet-5-5');
    const viaApi = new ClaudeEnricher({} as MessagesClientInterface, 'claude-sonnet-5-5');
    expect(viaCode.model).toBe('claude-sonnet-5-5');
    expect(viaCode.worstCaseMicros(lesson)).toBe(viaApi.worstCaseMicros(lesson));
    expect(viaCode.expectedMicros(lesson)).toBe(viaApi.expectedMicros(lesson));
    expect(viaCode.cacheKey(lesson)).toBe(viaApi.cacheKey(lesson));
    expect(() => new ClaudeCodeEnricher(new FakeCli(result()), 'claude-made-up')).toThrow(
      'no price for model claude-made-up',
    );
  });

  it('reports an error result with what it cost', async () => {
    const outcome = await new ClaudeCodeEnricher(
      new FakeCli(
        result({
          is_error: true,
          subtype: 'error_max_budget_usd',
          total_cost_usd: 0.5,
          result: undefined,
        }),
      ),
    ).draft(lesson);
    expect(outcome).toEqual({
      kind: 'failed',
      reason: 'Claude Code stopped: error_max_budget_usd',
      costMicros: 500_000,
    });
    const refused = await new ClaudeCodeEnricher(
      new FakeCli(
        result({
          is_error: true,
          subtype: 'success',
          result: 'Declined.',
          total_cost_usd: undefined,
        }),
      ),
    ).draft(lesson);
    expect(refused).toEqual({
      kind: 'failed',
      reason: 'Claude Code stopped: Declined.',
      costMicros: 0,
    });
    const bare = await new ClaudeCodeEnricher(
      new FakeCli(result({ is_error: true, subtype: undefined, result: undefined })),
    ).draft(lesson);
    expect(bare).toMatchObject({ kind: 'failed', reason: 'Claude Code stopped: unknown error' });
  });

  it('reports an answer that is not practice', async () => {
    const outcome = await new ClaudeCodeEnricher(
      new FakeCli(result({ structured_output: { summary: 'only' } })),
    ).draft(lesson);
    expect(outcome).toEqual({
      kind: 'failed',
      reason: 'the answer was not valid practice JSON',
      costMicros: 45_100,
    });
  });

  it('throws when Claude Code prints no result', async () => {
    const broken = new ClaudeCodeEnricher(
      new FakeCli({ code: 1, stdout: 'not json', stderr: 'Error: boom\nmore' }),
    );
    await expect(broken.draft(lesson)).rejects.toThrow('Claude Code failed: Error: boom');
    const silent = new ClaudeCodeEnricher(new FakeCli({ code: 2, stdout: '', stderr: '' }));
    await expect(silent.draft(lesson)).rejects.toThrow('Claude Code failed: exit code 2');
  });

  it('checks that Claude Code is signed in', async () => {
    const signedIn = new FakeCli({ code: 0, stdout: '{"loggedIn":true}', stderr: '' });
    await new ClaudeCodeEnricher(signedIn).ready();
    expect(signedIn.calls[0]?.args).toEqual(['auth', 'status', '--json']);
    const signedOut = new ClaudeCodeEnricher(
      new FakeCli({ code: 1, stdout: '{"loggedIn":false}', stderr: '' }),
    );
    await expect(signedOut.ready()).rejects.toThrow(
      /Claude Code is not signed in.*claude auth login/,
    );
    const garbled = new ClaudeCodeEnricher(new FakeCli({ code: 0, stdout: 'huh', stderr: '' }));
    await expect(garbled.ready()).rejects.toThrow(/not signed in/);
  });

  it('drafts a slide deck with the deck prompt, request and cache version', async () => {
    const deckAnswer = { slides: [{ title: 'T', section: '', points: ['A.', 'B.', 'C.'] }] };
    const cli = new FakeCli(result({ structured_output: deckAnswer }));
    const decks = new ClaudeCodeEnricher(cli, 'claude-opus-5-5', DECK_SPEC);
    expect(await decks.draft(lesson)).toMatchObject({ kind: 'draft', draft: deckAnswer });
    const args = cli.calls[0]?.args ?? [];
    expect(flag(args, '--system-prompt')).toBe(DECK_PROMPT);
    expect(cli.calls[0]?.stdin).toContain('Make the slide deck for this lesson.');
    expect(decks.cacheKey(lesson)).not.toBe(new ClaudeCodeEnricher(cli).cacheKey(lesson));
    expect(createDeckEnricher('claude-haiku-5-5').model).toBe('claude-haiku-5-5');
    expect(createDeckApiEnricher('claude-haiku-5-5', {} as never).model).toBe('claude-haiku-5-5');
  });

  it('builds the real runner', () => {
    expect(createClaudeCodeEnricher().model).toBe('claude-opus-5-5');
    expect(createClaudeCodeEnricher('claude-haiku-5-5').model).toBe('claude-haiku-5-5');
  });
});

const unit: LessonText = {
  lessonId: 'b/apply-grace',
  title: 'Apply grace',
  body: 'unit: Grace\nbrief: Advise a friend.\n\n## Start\n\nGrace first.',
  context: 'Week 2, Law: Explain the law to a friend.',
};

/** Every object in a JSON schema, so a test can look for one that can hold nothing. */
function objects(schema: unknown): Record<string, unknown>[] {
  if (Array.isArray(schema)) return schema.flatMap(objects);
  if (typeof schema !== 'object' || schema === null) return [];
  const node = schema as Record<string, unknown>;
  const own = node.type === 'object' ? [node] : [];
  return [...own, ...Object.values(node).flatMap(objects)];
}

describe('coursework drafting', () => {
  it("the coursework specs' JSON schemas are accepted", () => {
    for (const output of [OutlineOutput, QuizOutput]) {
      const { schema } = betaZodOutputFormat(output);
      expect(schema).toMatchObject({ type: 'object' });
      // Structured outputs close every object, so a record would admit only {}.
      for (const node of objects(schema)) {
        expect(Object.keys(node.properties as object).length).toBeGreaterThan(0);
      }
    }
  });

  it('refuses an answer that is not an outline', async () => {
    const outline = await new ClaudeCodeEnricher(
      new FakeCli(result({ structured_output: { units: 'none' } })),
      'claude-opus-5-5',
      OUTLINE_SPEC,
    ).draft(lesson);
    expect(outline).toMatchObject({ reason: 'the answer was not valid outline JSON' });
  });

  it('drafts an outline with the outline prompt', async () => {
    const outline = {
      units: [
        {
          week: 1,
          title: 'Grace',
          lessons: ['b/one/start'],
          assignment: { id: 'b/apply-grace', title: 'Apply', brief: 'Do it.' },
        },
      ],
    };
    const cli = new FakeCli(result({ structured_output: outline }));
    const outlines = new ClaudeCodeEnricher(cli, 'claude-opus-5-5', OUTLINE_SPEC);
    expect(await outlines.draft(lesson)).toMatchObject({ kind: 'draft', draft: outline });
    expect(flag(cli.calls[0]?.args ?? [], '--system-prompt')).toBe(OUTLINE_PROMPT);
    // Every assignment is a quiz now: the outline names no kind and no code book.
    expect(OUTLINE_PROMPT_VERSION).toBe('outline-v3');
    expect(OUTLINE_PROMPT).not.toMatch(/code book|"written"|"code"|kind/);
    expect(OUTLINE_PROMPT).toContain('quiz');
    expect(cli.calls[0]?.stdin).toContain('Draft the course outline for this book.');
    expect(outlines.cacheKey(lesson)).toBe(
      draftCacheKey('claude-opus-5-5', lesson, OUTLINE_PROMPT_VERSION),
    );
  });

  it('the user turn carries the other units but the cache key does not', () => {
    const message = lessonMessage(unit, undefined, QUIZ_SPEC.ask);
    expect(message).toContain('Week 2, Law: Explain the law to a friend.');
    expect(message).toContain(unit.body);
    expect(lessonMessage(lesson, undefined)).not.toContain('<context>');
    const other = { ...unit, context: 'Week 3, Love: Something else.' };
    const key = draftCacheKey('claude-opus-5-5', unit, QUIZ_PROMPT_VERSION);
    expect(draftCacheKey('claude-opus-5-5', other, QUIZ_PROMPT_VERSION)).toBe(key);
    const enricher = new ClaudeCodeEnricher(new FakeCli(result()), 'claude-opus-5-5', QUIZ_SPEC);
    expect(enricher.cacheKey(other)).toBe(key);
    expect(enricher.cacheKey({ ...unit, body: `${unit.body}.` })).not.toBe(key);
  });

  it('the estimate counts the quiz prompt', () => {
    const price = priceOf('claude-opus-5-5');
    const practice = new ClaudeCodeEnricher(
      new FakeCli(result()),
      'claude-opus-5-5',
      PRACTICE_SPEC,
    );
    const coursework = new ClaudeCodeEnricher(new FakeCli(result()), 'claude-opus-5-5', QUIZ_SPEC);
    expect(coursework.worstCaseMicros(unit)).toBeGreaterThan(practice.worstCaseMicros(unit));
    expect(coursework.expectedMicros(unit)).toBeGreaterThan(practice.expectedMicros(unit));
    expect(coursework.worstCaseMicros(unit)).toBe(worstCaseMicros(price, unit, QUIZ_SPEC));
    // The other units are sent too, so they count.
    const alone: LessonText = { lessonId: unit.lessonId, title: unit.title, body: unit.body };
    expect(worstCaseMicros(price, unit, QUIZ_SPEC)).toBeGreaterThan(
      worstCaseMicros(price, alone, QUIZ_SPEC),
    );
    expect(expectedMicros(price, unit, QUIZ_SPEC)).toBeGreaterThan(
      expectedMicros(price, alone, QUIZ_SPEC),
    );
    // Practice and slides print the estimates they always have.
    expect(
      new ClaudeCodeEnricher(new FakeCli(result()), 'claude-opus-5-5', DECK_SPEC).worstCaseMicros(
        lesson,
      ),
    ).toBe(practice.worstCaseMicros(lesson));
  });

  it('budgets the output of a quiz and an outline, and leaves practice and slides alone', () => {
    const price = priceOf('claude-opus-5-5');
    const input = Math.ceil((QUIZ_PROMPT.length + unit.body.length + 41) / 3);
    expect(unit.context?.length).toBe(41);
    expect(worstCaseMicros(price, unit, QUIZ_SPEC)).toBe(
      Math.ceil(1.25 * (input * 4 + 20_000 * 20)),
    );
    expect(expectedMicros(price, unit, QUIZ_SPEC)).toBe(input * 4 + 6_000 * 20);
    const practiceInput = Math.ceil((SYSTEM_PROMPT.length + lesson.body.length) / 3);
    for (const spec of [PRACTICE_SPEC, DECK_SPEC]) {
      expect(worstCaseMicros(price, lesson, spec)).toBe(
        Math.ceil(1.25 * (practiceInput * 4 + MAX_TOKENS * 20)),
      );
      expect(expectedMicros(price, lesson, spec)).toBe(practiceInput * 4 + 3_000 * 20);
    }
    const outlineInput = Math.ceil((OUTLINE_PROMPT.length + lesson.body.length) / 3);
    // A 146-lesson outline alone runs to about 5k output tokens.
    expect(worstCaseMicros(price, lesson, OUTLINE_SPEC)).toBe(
      Math.ceil(1.25 * (outlineInput * 4 + 20_000 * 20)),
    );
    expect(expectedMicros(price, lesson, OUTLINE_SPEC)).toBe(outlineInput * 4 + 6_000 * 20);
    expect(worstCaseMicros(price, lesson)).toBe(worstCaseMicros(price, lesson, PRACTICE_SPEC));
    expect(expectedMicros(price, lesson)).toBe(expectedMicros(price, lesson, PRACTICE_SPEC));
  });

  it('builds the four coursework enrichers', () => {
    expect(createOutlineEnricher().model).toBe('claude-opus-5-5');
    expect(createQuizEnricher('claude-haiku-5-5').model).toBe('claude-haiku-5-5');
    expect(createOutlineApiEnricher(undefined, {} as never).model).toBe('claude-opus-5-5');
    expect(createQuizApiEnricher('claude-haiku-5-5', {} as never).model).toBe('claude-haiku-5-5');
  });
});

describe('quiz drafting', () => {
  const quizUnit: LessonText = {
    lessonId: 'b/apply-grace',
    title: 'Apply grace',
    body: 'unit: Grace\nbrief: Advise a friend.\n\n## Start\n\nGrace first.',
    context: 'Week 2, Law: Explain the law to a friend.',
  };
  const question = (answer: number) => ({
    prompt: 'What comes first?',
    choices: ['Grace', 'Law', 'Works', 'Rules'],
    answer,
    quote: 'Grace first.',
  });
  const answer = { title: 'Grace in practice', hours: 0.5, scenario: '', questions: [question(0)] };

  it('draft() adds the kind and drops an empty scenario', async () => {
    const cli = new FakeCli(result({ total_cost_usd: 0.1, structured_output: answer }));
    const enricher = new ClaudeCodeEnricher(cli, 'claude-opus-5-5', QUIZ_SPEC);
    const quiz: QuizDraft = {
      kind: 'quiz',
      title: 'Grace in practice',
      hours: 0.5,
      questions: [question(0)],
    };
    expect(await enricher.draft(quizUnit)).toEqual({
      kind: 'draft',
      draft: quiz,
      costMicros: 100_000,
    });
    const args = cli.calls[0]?.args ?? [];
    expect(flag(args, '--system-prompt')).toBe(QUIZ_PROMPT);
    expect(JSON.parse(flag(args, '--json-schema') ?? '')).toMatchObject({ type: 'object' });
    expect(cli.calls[0]?.stdin).toContain("Draft the quiz this unit's brief describes.");
    expect(cli.calls[0]?.stdin).toContain('Week 2, Law: Explain the law to a friend.');
    expect(enricher.cacheKey(quizUnit)).toBe(
      draftCacheKey('claude-opus-5-5', quizUnit, QUIZ_PROMPT_VERSION),
    );
    expect(QuizDraftSchema.parse(quiz)).toEqual(quiz);
  });

  it('keeps a scenario that says something', async () => {
    const scenario = 'Sam keeps every rule and still feels lost.';
    const cli = new FakeCli(result({ structured_output: { ...answer, scenario: ` ${scenario}` } }));
    const outcome = await new ClaudeCodeEnricher(cli, 'claude-opus-5-5', QUIZ_SPEC).draft(quizUnit);
    expect(outcome).toMatchObject({ kind: 'draft', draft: { scenario } });
    if (outcome.kind === 'draft')
      expect(QuizDraftSchema.parse(outcome.draft)).toEqual(outcome.draft);
  });

  it('refuses an answer that is not a quiz', async () => {
    const outcome = await new ClaudeCodeEnricher(
      new FakeCli(result({ structured_output: { ...answer, questions: 'none' } })),
      'claude-opus-5-5',
      QUIZ_SPEC,
    ).draft(quizUnit);
    expect(outcome).toMatchObject({ kind: 'failed', reason: 'the answer was not valid quiz JSON' });
    expect(() => QuizDraftSchema.parse({ ...answer, kind: 'essay' })).toThrow();
  });

  it('budgets 20k tokens of output, thinking included, and expects 6k', () => {
    const price = priceOf('claude-opus-5-5');
    const input = Math.ceil(
      (QUIZ_PROMPT.length + quizUnit.body.length + (quizUnit.context?.length ?? 0)) / 3,
    );
    expect(worstCaseMicros(price, quizUnit, QUIZ_SPEC)).toBe(
      Math.ceil(1.25 * (input * 4 + 20_000 * 20)),
    );
    expect(expectedMicros(price, quizUnit, QUIZ_SPEC)).toBe(input * 4 + 6_000 * 20);
    // Claude Code takes no output limit, only a spending cap: the worst case is that cap.
    const enricher = new ClaudeCodeEnricher(new FakeCli(result()), 'claude-opus-5-5', QUIZ_SPEC);
    expect(enricher.worstCaseMicros(quizUnit)).toBe(worstCaseMicros(price, quizUnit, QUIZ_SPEC));
    expect(QUIZ_SPEC.noun).toBe('quiz');
  });

  it("states the policy's numbers and the rules that keep a quiz instantly gradable", () => {
    expect(QUIZ_PROMPT_VERSION).toBe('quiz-v3');
    for (const rule of [
      `${String(MIN_QUESTIONS)} to ${String(MAX_QUESTIONS)} questions`,
      `${String(MIN_QUIZ_HOURS)} to ${String(MAX_QUIZ_HOURS)}`,
      `at most ${String(MAX_SCENARIO_WORDS)} words`,
      `more than ${String(CHOICES.max)}`,
      'exactly one',
      '0-based index',
      '"all of the above"',
      '"none of the above"',
      '"both A and B"',
      'double negatives',
      'opinion',
      'trick',
      'dates, page or chapter numbers, word counts',
      '"which lesson said"',
      'Spread the right answers',
      'scenario',
      'character for character',
      `a whole sentence of at least ${String(MIN_QUOTE_WORDS)} words`,
      'never ask the learner to write',
      // Quotes are checked against the raw Markdown, marks and all.
      'asterisks, underscores',
      'or choose a sentence that has none',
      'ignoring only spacing',
      // Answerable at once, with one time per question in the hours guidance.
      'answers it at once',
      'about 2 minutes a question',
      'what the lessons say would happen next',
      // Spread over the main ideas, not every lesson.
      "the unit's main ideas",
      'each question rests on one lesson',
      // A title names what the quiz checks, never something to write or build.
      'write, build, implement, design or plan',
      '"Diagnose…", "Choose…", "Judge…" or "Spot…"',
      'keeping its topic',
      // The right choice may not give itself away by length (QuizPolicy counts it).
      'never make the right choice longer, more detailed or more qualified than the wrong ones',
      'as specific and as long as the right one',
      'a plausible statement a confused learner might pick',
      'must be neither the longest nor the shortest of its question',
      'more often than the limit',
      `no more than one question in ${String(Math.round(1 / MAX_LENGTH_TELL_SHARE))}`,
      "so its length should vary like the wrong choices' lengths",
      `at most ${String(Math.floor(MAX_QUESTIONS * MAX_LENGTH_TELL_SHARE))} of ${String(MAX_QUESTIONS)} questions`,
      'the questions where the right choice is the longest and those where it is the shortest',
      'if either count passes the limit',
      'without changing which choice is right',
      // A free lesson's practice check is public, and so would be a quiz question copying it.
      "Never reuse a lesson's practice question",
    ]) {
      expect(QUIZ_PROMPT).toContain(rule);
    }
    for (const gone of [
      'leave out links and formatting marks',
      'and why',
      'every lesson of the unit',
      'a minute or two',
      '5 minutes',
      'unless the brief clearly calls for another',
      'about the same length and style',
      'more often than chance',
    ]) {
      expect(QUIZ_PROMPT).not.toContain(gone);
    }
    // The quote and wrong-choice rules are the practice prompt's own words.
    expect(SYSTEM_PROMPT).toContain(QUOTE_EXACTLY);
    expect(QUIZ_PROMPT).toContain(QUOTE_EXACTLY);
    expect(SYSTEM_PROMPT).toContain(PLAUSIBLE_WRONG_CHOICES);
    expect(QUIZ_PROMPT).toContain(PLAUSIBLE_WRONG_CHOICES);
  });

  it("asks a quiz repair about the unit's lessons and a practice repair about the lesson", () => {
    const problems = ['question 1: quote is not in the lesson'];
    expect(lessonMessage(quizUnit, problems, QUIZ_SPEC.ask, QUIZ_SPEC.repairFor)).toContain(
      "An earlier draft for the unit's lessons had these problems.",
    );
    expect(lessonMessage(quizUnit, problems)).toContain(
      'An earlier draft for this lesson had these problems.',
    );
    expect(PRACTICE_SPEC.repairFor).toBeUndefined();
  });

  it('sends a quiz repair through Claude Code with the unit wording', async () => {
    const cli = new FakeCli(result({ structured_output: answer }));
    await new ClaudeCodeEnricher(cli, 'claude-opus-5-5', QUIZ_SPEC).draft(quizUnit, ['bad']);
    expect(cli.calls[0]?.stdin).toContain("An earlier draft for the unit's lessons had");
  });

  it('builds the quiz enrichers', () => {
    expect(createQuizEnricher().model).toBe('claude-opus-5-5');
    expect(createQuizApiEnricher('claude-haiku-5-5', {} as never).model).toBe('claude-haiku-5-5');
  });

  it("reads an outline cache written before kinds went, dropping each assignment's kind", () => {
    const unit = (kind?: string) => ({
      week: 1,
      title: 'Grace',
      lessons: ['b/one/start'],
      assignment: { id: 'b/a', ...(kind === undefined ? {} : { kind }), title: 'A', brief: 'B.' },
    });
    expect(OutlineDraftSchema.parse({ units: [unit('code')] })).toEqual({ units: [unit()] });
    expect(OutlineDraftSchema.parse({ units: [unit()] })).toEqual({ units: [unit()] });
    expect(() => OutlineDraftSchema.parse({ units: [unit('essay')] })).toThrow();
    expect(() => OutlineOutput.parse({ units: [unit('written')] })).toThrow();
  });
});

describe('NodeClaudeCli', () => {
  const echo = new NodeClaudeCli(process.execPath, {
    PATH: process.env.PATH,
    ANTHROPIC_API_KEY: 'should-not-pass',
    ANTHROPIC_AUTH_TOKEN: 'should-not-pass',
    KEEP: 'kept',
  });

  it('passes stdin and arguments, and keeps API credentials away from Claude Code', async () => {
    const script =
      "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{process.stdout.write(JSON.stringify({s,arg:process.argv[1],key:process.env.ANTHROPIC_API_KEY??null,token:process.env.ANTHROPIC_AUTH_TOKEN??null,keep:process.env.KEEP}));process.stderr.write('warn');process.exitCode=3})";
    const out = await echo.run(['-e', script, 'hello'], 'the lesson');
    expect(out.code).toBe(3);
    expect(out.stderr).toBe('warn');
    expect(JSON.parse(out.stdout)).toEqual({
      s: 'the lesson',
      arg: 'hello',
      key: null,
      token: null,
      keep: 'kept',
    });
  });

  it('reports a run killed by a signal as a failed exit', async () => {
    const out = await echo.run(['-e', "process.kill(process.pid, 'SIGKILL')"], '');
    expect(out.code).toBe(1);
  });

  it('passes on other launch errors', async () => {
    const { tmpdir } = await import('node:os');
    await expect(new NodeClaudeCli(tmpdir(), {}).run([], '')).rejects.toThrow(
      /EACCES|EISDIR|spawn/,
    );
  });

  it('says when claude is not installed', async () => {
    await expect(new NodeClaudeCli('claude-not-installed-here', {}).run([], '')).rejects.toThrow(
      'the `claude` command was not found',
    );
  });
});

describe('ClaudeEnricher.ready', () => {
  const client = (retrieve: () => Promise<unknown>): MessagesClientInterface => ({
    create: (): Promise<DraftResponse> => Promise.reject(new Error('unused')),
    retrieveModel: retrieve,
  });
  it('accepts working credentials and explains each failure', async () => {
    await new ClaudeEnricher(client(() => Promise.resolve({}))).ready();
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    const fail = (error: Error) => new ClaudeEnricher(client(() => Promise.reject(error))).ready();
    await expect(fail(new Anthropic.CredentialsError('none'))).rejects.toThrow(
      /no Anthropic API credentials.*--via claude-code/,
    );
    await expect(
      fail(new Anthropic.AuthenticationError(401, undefined, 'bad', new Headers())),
    ).rejects.toThrow(/refused these credentials/);
    await expect(
      fail(new Anthropic.NotFoundError(404, undefined, 'gone', new Headers())),
    ).rejects.toThrow(/claude-opus-5-5 is not available/);
    await expect(fail(new Error('network down'))).rejects.toThrow('network down');
  });
});
