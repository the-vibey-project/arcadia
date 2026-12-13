// Drafts a lesson's practice with Claude (arcadia enrich). Estimates are local, from the text's
// length and max_tokens, so the CLI can print them before any call and before credentials
// are read. The answer comes back as JSON matching PracticeOutput (structured outputs); the
// limits (counts, lengths, quotes) are left to the domain PracticePolicy, which checks the
// draft afterwards, because structured outputs accept only part of JSON Schema.
// Every call is priced from the usage the API reports, by the model that actually served it
// (a refusal can fall back to another model), so a failed or cut-off answer is still paid for.
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type {
  DraftOutcome,
  EnricherInterface,
  LessonText,
  PracticeDraft,
} from '@arcadia/application';
import type {
  DraftRequest,
  DraftResponse,
  MessagesClientInterface,
} from './interfaces/messages-client.interface';
import {
  DEAREST,
  DEFAULT_MODEL,
  MAX_TOKENS,
  MODEL_PRICES,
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

const FAILURES: Record<string, string> = {
  refusal: 'the model declined this lesson',
  max_tokens: 'the answer ran past the output limit',
};

export class ClaudeEnricher<D = PracticeDraft> implements EnricherInterface<D> {
  readonly #price: ModelPrice;

  constructor(
    private readonly client: MessagesClientInterface,
    readonly model: string = DEFAULT_MODEL,
    private readonly spec: DraftSpec<D> = PRACTICE_SPEC as unknown as DraftSpec<D>,
  ) {
    this.#price = priceOf(model);
  }

  async ready(): Promise<void> {
    try {
      await this.client.retrieveModel(this.model);
    } catch (error) {
      if (error instanceof Anthropic.CredentialsError) {
        throw new Error(
          'no Anthropic API credentials: set ANTHROPIC_API_KEY or run `ant auth login`. `claude auth login` signs in Claude Code only; to draft on that login, use --via claude-code',
        );
      }
      if (error instanceof Anthropic.AuthenticationError) {
        throw new Error(
          'the Anthropic API refused these credentials: replace or unset ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN, or run `ant auth login` again',
        );
      }
      if (error instanceof Anthropic.NotFoundError) {
        throw new Error(`model ${this.model} is not available to this account`);
      }
      throw error;
    }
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
    const response = await this.client.create(this.#request(lesson, problems));
    const costMicros = this.#cost(response);
    const failure = FAILURES[response.stop_reason ?? ''];
    if (failure) return { kind: 'failed', reason: failure, costMicros };
    const draft = this.#parse(response);
    if (!draft) {
      return { kind: 'failed', reason: notADraft(this.spec), costMicros };
    }
    return { kind: 'draft', draft, costMicros };
  }

  #request(lesson: LessonText, problems: string[] | undefined): DraftRequest {
    return {
      model: this.model,
      max_tokens: this.spec.maxTokens ?? MAX_TOKENS,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium', format: betaZodOutputFormat(this.spec.schema) },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [
        { type: 'text', text: this.spec.systemPrompt, cache_control: { type: 'ephemeral' } },
      ],
      messages: [
        {
          role: 'user',
          content: lessonMessage(lesson, problems, this.spec.ask, this.spec.repairFor),
        },
      ],
    };
  }

  #parse(response: DraftResponse): D | null {
    // After a fallback the declined model's text comes first; the served answer is last.
    const text = [...response.content].reverse().find((block) => block.type === 'text');
    if (!text) return null;
    try {
      return readDraft(this.spec, JSON.parse(text.text));
    } catch {
      return null;
    }
  }

  #cost(response: DraftResponse): number {
    const { inputPerMTok, outputPerMTok } = MODEL_PRICES[response.model] ?? DEAREST;
    const usage = response.usage;
    return Math.ceil(
      usage.input_tokens * inputPerMTok +
        (usage.cache_creation_input_tokens ?? 0) * inputPerMTok * 1.25 +
        (usage.cache_read_input_tokens ?? 0) * inputPerMTok * 0.1 +
        usage.output_tokens * outputPerMTok,
    );
  }
}

/**
 * How long one request may take: what the SDK itself expects of a request this size (an hour
 * per 128k output tokens), and never under its 10-minute default. The SDK refuses a request
 * with no timeout whose expected time passes 10 minutes (some 22k tokens) before sending it,
 * so every request carries one.
 */
export function requestTimeoutMs(maxTokens: number): number {
  return Math.max(10 * 60_000, Math.ceil((60 * 60_000 * maxTokens) / 128_000));
}

/** The real client: the one place the SDK reaches the network. */
export class AnthropicMessagesClient implements MessagesClientInterface {
  constructor(private readonly sdk: Anthropic) {}

  create(params: DraftRequest): Promise<DraftResponse> {
    return this.sdk.beta.messages.create(params, { timeout: requestTimeoutMs(params.max_tokens) });
  }

  retrieveModel(model: string): Promise<unknown> {
    return this.sdk.models.retrieve(model);
  }
}

/**
 * Builds the enricher arcadia enrich uses. Credentials come from the SDK's own lookup
 * (ANTHROPIC_API_KEY, or a profile from `ant auth login`); nothing here reads or stores them.
 */
export function createClaudeEnricher(
  model?: string,
  sdk: Anthropic = new Anthropic(),
): ClaudeEnricher {
  return new ClaudeEnricher(new AnthropicMessagesClient(sdk), model);
}

/** The API route for slide decks (arcadia slides --via api). */
export function createDeckApiEnricher(model?: string, sdk: Anthropic = new Anthropic()) {
  return new ClaudeEnricher(new AnthropicMessagesClient(sdk), model, DECK_SPEC);
}

/** The API route for course outlines (arcadia coursework --via api). */
export function createOutlineApiEnricher(model?: string, sdk: Anthropic = new Anthropic()) {
  return new ClaudeEnricher(new AnthropicMessagesClient(sdk), model, OUTLINE_SPEC);
}

/** The API route for quizzes (arcadia coursework --via api). */
export function createQuizApiEnricher(model?: string, sdk: Anthropic = new Anthropic()) {
  return new ClaudeEnricher(new AnthropicMessagesClient(sdk), model, QUIZ_SPEC);
}
