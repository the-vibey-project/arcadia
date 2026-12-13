import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import type { LessonText, PracticeDraft } from '@arcadia/application';
import {
  AnthropicMessagesClient,
  ClaudeEnricher,
  createClaudeEnricher,
  createQuizApiEnricher,
  QUIZ_PROMPT,
  QUIZ_SPEC,
  requestTimeoutMs,
  MAX_TOKENS,
  PROMPT_VERSION,
  SYSTEM_PROMPT,
} from '../src/enrich';
import type {
  DraftRequest,
  DraftResponse,
  MessagesClientInterface,
} from '../src/enrich/interfaces/messages-client.interface';

const lesson: LessonText = {
  lessonId: 'b/one/start',
  title: 'Start',
  body: 'x'.repeat(3000),
};

const draft: PracticeDraft = {
  summary: 'Grace first.',
  checks: [{ prompt: 'Which?', choices: ['A', 'B'], answer: 0, explain: 'A.' }],
  cards: [{ front: 'F', back: 'B', quote: 'Q' }],
  exam: [{ prompt: 'Why?', choices: ['A', 'B'], answer: 1, explain: 'B.', quote: 'Q' }],
};

const reply = (over: Partial<Record<string, unknown>> = {}): DraftResponse =>
  ({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [{ type: 'text', text: JSON.stringify(draft), citations: null }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: {
      input_tokens: 1000,
      output_tokens: 2000,
      cache_creation_input_tokens: 200,
      cache_read_input_tokens: 300,
    },
    ...over,
  }) as unknown as DraftResponse;

class FakeClient implements MessagesClientInterface {
  sent: DraftRequest[] = [];
  constructor(private readonly answer: DraftResponse = reply()) {}
  create(params: DraftRequest): Promise<DraftResponse> {
    this.sent.push(params);
    return Promise.resolve(this.answer);
  }
  retrieveModel(): Promise<unknown> {
    return Promise.resolve({});
  }
}

const inputTokens = Math.ceil((SYSTEM_PROMPT.length + lesson.body.length) / 3);

describe('ClaudeEnricher', () => {
  it('prices the worst case locally', () => {
    const enricher = new ClaudeEnricher(new FakeClient());
    expect(enricher.model).toBe('claude-opus-5-5');
    expect(enricher.worstCaseMicros(lesson)).toBe(
      Math.ceil(1.25 * (inputTokens * 4 + MAX_TOKENS * 20)),
    );
    expect(enricher.expectedMicros(lesson)).toBe(inputTokens * 4 + 3000 * 20);
    const haiku = new ClaudeEnricher(new FakeClient(), 'claude-haiku-5-5');
    expect(haiku.expectedMicros(lesson)).toBe(Math.ceil(inputTokens * 0.1 + 3000 * 0.5));
  });

  it('refuses an unknown model', () => {
    expect(() => new ClaudeEnricher(new FakeClient(), 'claude-made-up')).toThrow(
      'no price for model claude-made-up',
    );
  });

  it('sends the lesson with a cached system prompt', async () => {
    const client = new FakeClient();
    await new ClaudeEnricher(client).draft(lesson);
    await new ClaudeEnricher(client).draft(lesson, ['card 1: quote is not in the lesson']);
    const [first, repair] = client.sent;
    expect(first).toMatchObject({
      model: 'claude-opus-5-5',
      max_tokens: MAX_TOKENS,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium', format: { type: 'json_schema' } },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
    });
    const text = (m: DraftRequest | undefined) => JSON.stringify(m?.messages);
    expect(text(first)).toContain('<lesson title=\\"Start\\">');
    expect(text(first)).not.toContain('problems');
    expect(text(repair)).toContain('card 1: quote is not in the lesson');
  });

  it('maps the answer to a draft and prices it from usage', async () => {
    const outcome = await new ClaudeEnricher(new FakeClient()).draft(lesson);
    // 1000 × 4 + 200 × 4 × 1.25 + 300 × 4 × 0.1 + 2000 × 20
    expect(outcome).toEqual({ kind: 'draft', draft, costMicros: 45_120 });
    const noReason = await new ClaudeEnricher(new FakeClient(reply({ stop_reason: null }))).draft(
      lesson,
    );
    expect(noReason.kind).toBe('draft');
  });

  it('prices a fallback by the model that served it', async () => {
    const served = await new ClaudeEnricher(
      new FakeClient(reply({ model: 'claude-opus-5' })),
    ).draft(lesson);
    expect(served.costMicros).toBe(1000 * 5 + 200 * 5 * 1.25 + 300 * 5 * 0.1 + 2000 * 25);
    const unknown = await new ClaudeEnricher(
      new FakeClient(
        reply({
          model: 'claude-next',
          usage: {
            input_tokens: 10,
            output_tokens: 10,
            cache_creation_input_tokens: null,
            cache_read_input_tokens: null,
          },
        }),
      ),
    ).draft(lesson);
    expect(unknown.costMicros).toBe(10 * 5 + 10 * 25);
  });

  it('reads the answer of the model that served a fallback', async () => {
    const outcome = await new ClaudeEnricher(
      new FakeClient(
        reply({
          content: [
            { type: 'text', text: '{"summary":"half', citations: null },
            {
              type: 'fallback',
              from: { model: 'claude-opus-5-5' },
              to: { model: 'claude-opus-5' },
            },
            { type: 'text', text: JSON.stringify(draft), citations: null },
          ],
        }),
      ),
    ).draft(lesson);
    expect(outcome).toMatchObject({ kind: 'draft', draft });
  });

  it('treats refusal and max_tokens as failures', async () => {
    const outcome = (over: Partial<Record<string, unknown>>) =>
      new ClaudeEnricher(new FakeClient(reply(over))).draft(lesson);
    expect(await outcome({ stop_reason: 'refusal' })).toEqual({
      kind: 'failed',
      reason: 'the model declined this lesson',
      costMicros: 45_120,
    });
    expect(await outcome({ stop_reason: 'max_tokens' })).toMatchObject({
      kind: 'failed',
      reason: 'the answer ran past the output limit',
    });
    expect(
      await outcome({ content: [{ type: 'text', text: '{"summary":', citations: null }] }),
    ).toMatchObject({ kind: 'failed', reason: 'the answer was not valid practice JSON' });
    expect(
      await outcome({ content: [{ type: 'text', text: '{"summary":"x"}', citations: null }] }),
    ).toMatchObject({ kind: 'failed', reason: 'the answer was not valid practice JSON' });
    expect(await outcome({ content: [] })).toMatchObject({
      kind: 'failed',
      reason: 'the answer was not valid practice JSON',
    });
  });

  it('changes the cache key when the body, model or prompt version changes', () => {
    const opus = new ClaudeEnricher(new FakeClient());
    const sonnet = new ClaudeEnricher(new FakeClient(), 'claude-sonnet-5-5');
    const key = opus.cacheKey(lesson);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(opus.cacheKey({ ...lesson, title: 'Renamed' })).toBe(key);
    expect(opus.cacheKey({ ...lesson, body: `${lesson.body}.` })).not.toBe(key);
    expect(sonnet.cacheKey(lesson)).not.toBe(key);
    expect(PROMPT_VERSION).toBeTruthy();
  });
});

describe('ClaudeEnricher with the quiz spec', () => {
  const unit: LessonText = {
    lessonId: 'b/apply-grace',
    title: 'Apply grace',
    body: 'unit: Grace\nbrief: Advise a friend.\n\n## Start\n\nGrace first.',
    context: 'Week 2, Law: Explain the law to a friend.',
  };
  const quiz = {
    title: 'Grace in practice',
    hours: 0.5,
    scenario: 'Sam keeps every rule.',
    questions: [{ prompt: 'What first?', choices: ['Grace', 'Law'], answer: 0, quote: 'Grace.' }],
  };

  it('sends a 20k-token request with the quiz prompt and reads the quiz', async () => {
    const sent: unknown[] = [];
    const sdk = new Anthropic({
      apiKey: 'test-key',
      maxRetries: 0,
      fetch: (_url, init) => {
        if (init?.body) sent.push(JSON.parse(init.body as string));
        const body = reply({
          content: [{ type: 'text', text: JSON.stringify(quiz), citations: null }],
        });
        return Promise.resolve(
          new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }),
        );
      },
    });
    expect(await createQuizApiEnricher(undefined, sdk).draft(unit, ['bad'])).toMatchObject({
      kind: 'draft',
      draft: { kind: 'quiz', ...quiz },
    });
    expect(sent).toMatchObject([
      { max_tokens: 20_000, system: [{ type: 'text', text: QUIZ_PROMPT }] },
    ]);
    expect(JSON.stringify(sent)).toContain('Week 2, Law: Explain the law to a friend.');
    // Thinking is on (adaptive): it shares max_tokens with the quiz itself.
    expect(sent).toMatchObject([{ thinking: { type: 'adaptive' } }]);
    expect(JSON.stringify(sent)).toContain("An earlier draft for the unit's lessons had");
  });

  it('gives each request the time the SDK expects its size to take, 10 minutes at least', async () => {
    const options: unknown[] = [];
    const sdk = {
      beta: {
        messages: {
          create: (_params: unknown, opts: unknown) => {
            options.push(opts);
            return Promise.resolve(
              reply({ content: [{ type: 'text', text: JSON.stringify(quiz), citations: null }] }),
            );
          },
        },
      },
    } as unknown as Anthropic;
    await createQuizApiEnricher(undefined, sdk).draft(unit);
    expect(options).toEqual([{ timeout: 10 * 60_000 }]);
    expect(requestTimeoutMs(64_000)).toBe(30 * 60_000);
  });

  it('refuses an answer that is not a quiz', async () => {
    const answer = reply({
      content: [{ type: 'text', text: JSON.stringify({ quiz }), citations: null }],
    });
    const enricher = new ClaudeEnricher(new FakeClient(answer), 'claude-opus-5-5', QUIZ_SPEC);
    expect(await enricher.draft(unit)).toMatchObject({
      kind: 'failed',
      reason: 'the answer was not valid quiz JSON',
    });
  });
});

describe('createClaudeEnricher', () => {
  it('calls the Messages API through the SDK', async () => {
    const seen: { url?: string; beta?: string; body?: string } = {};
    const server = createServer((req: IncomingMessage, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        seen.url = req.url ?? '';
        seen.beta = String(req.headers['anthropic-beta']);
        seen.body = body;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(reply()));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const sdk = new Anthropic({
        apiKey: 'test-key',
        baseURL: `http://127.0.0.1:${String(port)}`,
        maxRetries: 0,
      });
      const enricher = createClaudeEnricher(undefined, sdk);
      expect(await enricher.draft(lesson)).toMatchObject({ kind: 'draft', draft });
      expect(seen.url).toMatch(/^\/v1\/messages/);
      expect(seen.beta).toContain('server-side-fallback-2026-07-01');
      expect(seen.body).toContain('"fallbacks":"default"');
      expect(new AnthropicMessagesClient(sdk)).toBeInstanceOf(AnthropicMessagesClient);
      await enricher.ready();
      expect(seen.url).toBe('/v1/models/claude-opus-5-5');
    } finally {
      server.close();
    }
  });
});
