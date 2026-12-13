// Drafts a lesson's practice through Claude Code (`claude -p`), on the login Claude Code
// already has (a claude.ai plan), so no API key is needed. Each call runs headless with every
// tool switched off, no settings, hooks, plugins, MCP servers or skills loaded, and no saved
// session: it can only read the lesson it is given and answer in the practice schema.
// `--max-budget-usd` holds each call to its worst case, and the cost Claude Code reports (the
// list price of the tokens used) is what the run's cap counts, so --max-usd still bounds how
// much of the plan one run can use.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import type { CourseworkOutline, QuizDraft } from '@arcadia/domain';
import type {
  DeckDraft,
  DraftOutcome,
  EnricherInterface,
  LessonText,
  PracticeDraft,
} from '@arcadia/application';
import type { ClaudeCliInterface, CliResult } from './interfaces/claude-cli.interface';
import {
  DEFAULT_MODEL,
  DECK_SPEC,
  OUTLINE_SPEC,
  PRACTICE_SPEC,
  QUIZ_SPEC,
  type DraftSpec,
  draftCacheKey,
  expectedMicros,
  lessonMessage,
  notADraft,
  priceOf,
  readDraft,
  worstCaseMicros,
  type ModelPrice,
} from './drafting';

const Result = z.object({
  is_error: z.boolean().optional(),
  subtype: z.string().optional(),
  result: z.string().optional(),
  total_cost_usd: z.number().optional(),
  structured_output: z.unknown().optional(),
});

const NOT_SIGNED_IN =
  'Claude Code is not signed in: run `claude auth login` (or /login inside Claude Code), then try again';

export class ClaudeCodeEnricher<D = PracticeDraft> implements EnricherInterface<D> {
  readonly #price: ModelPrice;
  readonly #answerSchema: string;

  constructor(
    private readonly cli: ClaudeCliInterface,
    readonly model: string = DEFAULT_MODEL,
    private readonly spec: DraftSpec<D> = PRACTICE_SPEC as unknown as DraftSpec<D>,
  ) {
    this.#price = priceOf(model);
    this.#answerSchema = JSON.stringify(betaZodOutputFormat(spec.schema).schema);
  }

  async ready(): Promise<void> {
    const status = await this.cli.run(['auth', 'status', '--json'], '');
    let loggedIn = false;
    try {
      loggedIn = (JSON.parse(status.stdout) as { loggedIn?: unknown }).loggedIn === true;
    } catch {
      loggedIn = false;
    }
    if (!loggedIn) throw new Error(NOT_SIGNED_IN);
  }

  worstCaseMicros(lesson: LessonText): number {
    return worstCaseMicros(this.#price, lesson, this.spec);
  }

  expectedMicros(lesson: LessonText): number {
    return expectedMicros(this.#price, lesson, this.spec);
  }

  cacheKey(lesson: LessonText): string {
    return draftCacheKey(this.model, lesson, this.spec.version);
  }

  async draft(lesson: LessonText, problems?: string[]): Promise<DraftOutcome<D>> {
    const run = await this.cli.run(
      this.#args(lesson),
      lessonMessage(lesson, problems, this.spec.ask, this.spec.repairFor),
    );
    const parsed = this.#result(run);
    const costMicros = Math.ceil((parsed.total_cost_usd ?? 0) * 1e6);
    if (parsed.is_error === true || parsed.subtype !== 'success') {
      const why = parsed.result ?? parsed.subtype ?? 'unknown error';
      return { kind: 'failed', reason: `Claude Code stopped: ${why}`, costMicros };
    }
    const draft = readDraft(this.spec, parsed.structured_output);
    if (draft === null) {
      return { kind: 'failed', reason: notADraft(this.spec), costMicros };
    }
    return { kind: 'draft', draft, costMicros };
  }

  #args(lesson: LessonText): string[] {
    return [
      '-p',
      '--output-format',
      'json',
      '--json-schema',
      this.#answerSchema,
      '--system-prompt',
      this.spec.systemPrompt,
      '--model',
      this.model,
      '--effort',
      'medium',
      '--max-budget-usd',
      (this.worstCaseMicros(lesson) / 1e6).toFixed(4),
      '--tools',
      '',
      '--setting-sources',
      '',
      '--strict-mcp-config',
      '--disable-slash-commands',
      '--no-session-persistence',
    ];
  }

  #result(run: CliResult): z.infer<typeof Result> {
    try {
      return Result.parse(JSON.parse(run.stdout));
    } catch {
      const said = run.stderr.split('\n')[0]?.trim();
      throw new Error(`Claude Code failed: ${said || `exit code ${String(run.code)}`}`);
    }
  }
}

/**
 * Runs the real `claude` program in a scratch folder. API credentials are taken out of its
 * environment, so Claude Code always uses its own login rather than a key that happens to be
 * set in the shell.
 */
export class NodeClaudeCli implements ClaudeCliInterface {
  constructor(
    private readonly command = 'claude',
    private readonly env: NodeJS.ProcessEnv = process.env,
  ) {}

  run(args: readonly string[], stdin: string): Promise<CliResult> {
    const env = { ...this.env };
    delete env.ANTHROPIC_API_KEY;
    delete env.ANTHROPIC_AUTH_TOKEN;
    return new Promise((resolve, reject) => {
      const child = spawn(this.command, args, { cwd: tmpdir(), env });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
      child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
      child.on('error', (error: NodeJS.ErrnoException) => {
        reject(
          error.code === 'ENOENT'
            ? new Error('the `claude` command was not found; install Claude Code or add it to PATH')
            : error,
        );
      });
      child.on('close', (code) => {
        resolve({ code: code ?? 1, stdout, stderr });
      });
      child.stdin.end(stdin);
    });
  }
}

export function createClaudeCodeEnricher(model?: string): ClaudeCodeEnricher {
  return new ClaudeCodeEnricher(new NodeClaudeCli(), model);
}

/** Slide decks through Claude Code (arcadia slides). */
export function createDeckEnricher(model?: string): ClaudeCodeEnricher<DeckDraft> {
  return new ClaudeCodeEnricher(new NodeClaudeCli(), model, DECK_SPEC);
}

/** Course outlines through Claude Code (arcadia coursework, first stage). */
export function createOutlineEnricher(model?: string): ClaudeCodeEnricher<CourseworkOutline> {
  return new ClaudeCodeEnricher(new NodeClaudeCli(), model, OUTLINE_SPEC);
}

/** One quiz per outlined unit through Claude Code (arcadia coursework, second stage). */
export function createQuizEnricher(model?: string): ClaudeCodeEnricher<QuizDraft> {
  return new ClaudeCodeEnricher(new NodeClaudeCli(), model, QUIZ_SPEC);
}
