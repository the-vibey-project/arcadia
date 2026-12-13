import { describe, expect, it } from 'vitest';
import type {
  Certificate,
  ChallengeResult,
  ChallengeView,
  IssueResult,
  PublicCertificate,
} from '@arcadia/application';
import { ActionTokenSigner } from '@arcadia/platform';
import {
  ActionSignedSet,
  CHALLENGE_TOKEN_SECONDS,
  CatalogFacts,
  FINAL_MAX_BODY,
  FINAL_TOKEN_SECONDS,
  MAX_BODY,
  QUIZ_TOKEN_SECONDS,
  assessmentRoute,
  certificateRoute,
  challengeRoute,
  gradeRoute,
  quizPath,
  quizRoute,
  verifyRoute,
} from '../lib/assessment-routes';
import type { SiteBook } from '../lib/catalog-types';

const SECRET = 'action-secret';
const T = 1_800_000_000;

describe('ActionSignedSet', () => {
  const at = (s: number) => new ActionSignedSet(SECRET, () => s);
  it('opens only its own kind, learner and unexpired tokens', async () => {
    const token = await at(T).issue('challenge', 'u1', '2026-W50', ['a#0', 'b#1']);
    expect(await at(T).open(token, 'challenge', 'u1')).toEqual({
      scope: '2026-W50',
      ids: ['a#0', 'b#1'],
    });
    expect(await at(T).open(token, 'final', 'u1')).toBeNull();
    expect(await at(T).open(token, 'challenge', 'u2')).toBeNull();
    expect(await at(T + CHALLENGE_TOKEN_SECONDS + 1).open(token, 'challenge', 'u1')).toBeNull();
    expect(await new ActionSignedSet('other', () => T).open(token, 'challenge', 'u1')).toBeNull();
    expect(await at(T).open('nonsense', 'challenge', 'u1')).toBeNull();
    const final = await at(T).issue('final', 'u1', 'b', ['b#e0']);
    expect(await at(T + FINAL_TOKEN_SECONDS + 1).open(final, 'final', 'u1')).toBeNull();
    expect(CHALLENGE_TOKEN_SECONDS).toBe(8 * 86_400);
    expect(FINAL_TOKEN_SECONDS).toBe(86_400);
  });

  it('refuses a genuine token whose payload is not a set', async () => {
    const odd = await new ActionTokenSigner(SECRET, () => T).issue('challenge', {
      ttlSeconds: 60,
      payload: { sub: 'u1', scope: 'w', ids: [1, 2] },
    });
    expect(await new ActionSignedSet(SECRET, () => T).open(odd, 'challenge', 'u1')).toBeNull();
    const noScope = await new ActionTokenSigner(SECRET, () => T).issue('challenge', {
      ttlSeconds: 60,
      payload: { sub: 'u1', ids: ['a'] },
    });
    expect(await new ActionSignedSet(SECRET, () => T).open(noScope, 'challenge', 'u1')).toBeNull();
  });
});

describe('a quiz token', () => {
  it('lives a day, opens only as a quiz and carries the assignment as its scope', async () => {
    const at = (s: number) => new ActionSignedSet(SECRET, () => s);
    const token = await at(T).issue('quiz', 'u1', 'b/quiz', ['b/quiz#0']);
    expect(await at(T).open(token, 'quiz', 'u1')).toEqual({ scope: 'b/quiz', ids: ['b/quiz#0'] });
    expect(await at(T).open(token, 'final', 'u1')).toBeNull();
    expect(await at(T + QUIZ_TOKEN_SECONDS).open(token, 'quiz', 'u1')).not.toBeNull();
    expect(await at(T + QUIZ_TOKEN_SECONDS + 1).open(token, 'quiz', 'u1')).toBeNull();
    expect(QUIZ_TOKEN_SECONDS).toBe(86_400);
  });
});

describe('CatalogFacts', () => {
  const book = {
    slug: 'b',
    title: 'The Book',
    assignments: [
      { id: 'b/one', slug: 'one', title: 'One', hours: 1 },
      { id: 'b/quiz', slug: 'quiz', title: 'Q', hours: 0.5 },
    ],
    course: { hours: 135.4, credits: 3, checks: 12, examItems: 30, lessonIds: ['b/c/l1'] },
  } as unknown as SiteBook;
  it('gives a course’s facts, its quizzes with their hours', () => {
    const facts = new CatalogFacts([book, { ...book, slug: 'plain', course: undefined }]);
    expect(facts.of('b')).toEqual({
      book: 'b',
      title: 'The Book',
      lessonIds: ['b/c/l1'],
      checks: 12,
      assignments: [
        { id: 'b/one', hours: 1 },
        { id: 'b/quiz', hours: 0.5 },
      ],
      hours: 135.4,
      credits: 3,
    });
    expect(facts.of('plain')).toBeNull();
    expect(facts.of('nope')).toBeNull();
    const noCredits = new CatalogFacts([
      { ...book, course: { hours: 5, checks: 1, examItems: 1, lessonIds: [] } },
    ]);
    expect(noCredits.of('b')).not.toHaveProperty('credits');
  });
});

const view: ChallengeView = { status: 'too_few', have: 2, need: 5 };
const result: ChallengeResult = { status: 'taken', score: 70 };

const deps = (over: Partial<Parameters<typeof challengeRoute>[1]> = {}) => {
  const calls: unknown[][] = [];
  return {
    calls,
    deps: {
      secret: SECRET as string | undefined,
      userId: () => Promise.resolve('u1' as string | null),
      sameOrigin: () => true,
      open: (userId: string) => {
        calls.push(['open', userId]);
        return Promise.resolve(view);
      },
      submit: (userId: string, token: unknown, answers: unknown) => {
        calls.push(['submit', userId, token, answers]);
        return Promise.resolve(result);
      },
      ...over,
    },
  };
};

const request = (method: string, body?: string, headers: Record<string, string> = {}) =>
  new Request('https://site.example/api/challenge', {
    method,
    ...(body === undefined ? {} : { body }),
    headers: { 'content-type': 'application/json', ...headers },
  });

describe('challengeRoute', () => {
  it('serves the view to a signed-in learner, privately', async () => {
    const { deps: d, calls } = deps();
    const response = await challengeRoute(request('GET'), d);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual(view);
    expect(calls).toEqual([['open', 'u1']]);
  });

  it('grades a submission', async () => {
    const { deps: d, calls } = deps();
    const response = await challengeRoute(
      request('POST', JSON.stringify({ token: 't', answers: [1, 2] })),
      d,
    );
    expect(await response.json()).toEqual(result);
    expect(calls).toEqual([['submit', 'u1', 't', [1, 2]]]);
  });

  it('answers 401, 503, 403 and 413, and treats bad JSON as an empty body', async () => {
    expect(
      (await challengeRoute(request('GET'), deps({ userId: () => Promise.resolve(null) }).deps))
        .status,
    ).toBe(401);
    expect((await challengeRoute(request('GET'), deps({ secret: undefined }).deps)).status).toBe(
      503,
    );
    expect(
      (await challengeRoute(request('POST', '{}'), deps({ sameOrigin: () => false }).deps)).status,
    ).toBe(403);
    expect((await challengeRoute(request('POST', 'x'.repeat(5000)), deps().deps)).status).toBe(413);
    expect(
      (await challengeRoute(request('POST', '{}', { 'content-length': '9999' }), deps().deps))
        .status,
    ).toBe(413);
    const { deps: d, calls } = deps();
    await challengeRoute(request('POST', 'not json'), d);
    expect(calls).toEqual([['submit', 'u1', undefined, undefined]]);
    expect((await challengeRoute(request('PUT', '{}'), deps().deps)).status).toBe(405);
  });
});

describe('the Pro routes: final assessment, grade, certificate', () => {
  const pro = (over: Record<string, unknown> = {}) => {
    const calls: unknown[][] = [];
    return {
      calls,
      deps: {
        secret: SECRET as string | undefined,
        userId: () => Promise.resolve('u1' as string | null),
        sameOrigin: () => true,
        hasPro: () => Promise.resolve(true),
        known: (book: string) => book === 'b',
        open: (userId: string, book: string) => {
          calls.push(['open', userId, book]);
          return Promise.resolve({ status: 'not_found' as const });
        },
        submit: (userId: string, book: string, token: unknown, answers: unknown) => {
          calls.push(['submit', userId, book, token, answers]);
          return Promise.resolve({ status: 'invalid' as const });
        },
        describe: (userId: string, book: string) => {
          calls.push(['describe', userId, book]);
          return Promise.resolve(null);
        },
        mine: (userId: string, book: string) => {
          calls.push(['mine', userId, book]);
          return Promise.resolve(null as PublicCertificate | null);
        },
        issue: (userId: string, book: string, name: unknown) => {
          calls.push(['issue', userId, book, name]);
          return Promise.resolve(issued);
        },
        ...over,
      },
    };
  };
  let issued: IssueResult = { status: 'bad_name' };
  const at = (path: string, method = 'GET', body?: string) =>
    new Request(`https://site.example${path}`, {
      method,
      ...(body === undefined ? {} : { body }),
    });

  it('answers 402 without Pro, 404 for a book without a course, 401 for a guest', async () => {
    const noPro = pro({ hasPro: () => Promise.resolve(false) }).deps;
    for (const [route, method] of [
      [assessmentRoute, 'GET'],
      [assessmentRoute, 'POST'],
      [gradeRoute, 'GET'],
      [certificateRoute, 'POST'],
    ] as const) {
      const r = await route(at('/x', method, method === 'POST' ? '{}' : undefined), 'b', noPro);
      expect(r.status).toBe(402);
      expect(await r.json()).toMatchObject({ plans: '/pricing' });
      const body = method === 'POST' ? '{}' : undefined;
      expect((await route(at('/x', method, body), 'nope', pro().deps)).status).toBe(404);
      const guest = pro({ userId: () => Promise.resolve(null) }).deps;
      expect((await route(at('/x', method, body), 'b', guest)).status).toBe(401);
    }
  });

  it('tells a learner without Pro where their certificate is, and reads it only then', async () => {
    const claimed = { id: 'a'.repeat(32), name: 'Ada' } as PublicCertificate;
    const { deps, calls } = pro({
      hasPro: () => Promise.resolve(false),
      mine: () => Promise.resolve(claimed),
    });
    const lapsed = await gradeRoute(at('/x', 'GET'), 'b', deps);
    expect(lapsed.status).toBe(402);
    expect(await lapsed.json()).toEqual({
      error: 'grades and certificates are part of Pro',
      plans: '/pricing',
      certificate: claimed,
    });
    const never = await gradeRoute(
      at('/x', 'GET'),
      'b',
      pro({ hasPro: () => Promise.resolve(false) }).deps,
    );
    expect(await never.json()).toMatchObject({ certificate: null });
    const member = pro();
    await gradeRoute(at('/x', 'GET'), 'b', member.deps);
    expect(member.calls.map((c) => c[0])).toEqual(['describe']);
    expect(calls).toEqual([]);
  });

  it('refuses cross-site writes, oversize bodies and other methods', async () => {
    const crossSite = pro({ sameOrigin: () => false }).deps;
    expect((await assessmentRoute(at('/x', 'POST', '{}'), 'b', crossSite)).status).toBe(403);
    expect((await certificateRoute(at('/x', 'POST', '{}'), 'b', crossSite)).status).toBe(403);
    expect(
      (await certificateRoute(at('/x', 'POST', 'x'.repeat(5000)), 'b', pro().deps)).status,
    ).toBe(413);
    expect(
      (await assessmentRoute(at('/x', 'POST', 'x'.repeat(FINAL_MAX_BODY + 1)), 'b', pro().deps))
        .status,
    ).toBe(413);
    expect((await gradeRoute(at('/x', 'POST', '{}'), 'b', pro().deps)).status).toBe(405);
    expect((await certificateRoute(at('/x', 'GET'), 'b', pro().deps)).status).toBe(405);
    expect((await assessmentRoute(at('/x', 'PUT', '{}'), 'b', pro().deps)).status).toBe(405);
    expect((await assessmentRoute(at('/x'), 'b', pro({ secret: undefined }).deps)).status).toBe(
      503,
    );
  });

  it('passes the learner, the book and the body through', async () => {
    const { deps: d, calls } = pro();
    await assessmentRoute(at('/x'), 'b', d);
    await assessmentRoute(at('/x', 'POST', JSON.stringify({ token: 't', answers: [1] })), 'b', d);
    await gradeRoute(at('/x'), 'b', d);
    await certificateRoute(at('/x', 'POST', JSON.stringify({ name: 'Ada' })), 'b', d);
    await certificateRoute(at('/x', 'POST', 'nope'), 'b', d);
    expect(calls).toEqual([
      ['open', 'u1', 'b'],
      ['submit', 'u1', 'b', 't', [1]],
      ['describe', 'u1', 'b'],
      ['issue', 'u1', 'b', 'Ada'],
      ['issue', 'u1', 'b', undefined],
    ]);
  });

  it('accepts a 40-item final with real-length lesson ids', async () => {
    const lessonId = `book/${'a-long-chapter-slug-'.repeat(3)}/${'a-long-lesson-slug-'.repeat(4)}`;
    const ids = Array.from({ length: 40 }, (_, i) => `${lessonId}#e${String(i % 2)}-${String(i)}`);
    expect(ids[0]?.length).toBeGreaterThan(140);
    const token = await new ActionSignedSet(SECRET, () => T).issue('final', 'u1', 'b', ids);
    const body = JSON.stringify({ token, answers: ids.map(() => 3) });
    expect(body.length).toBeGreaterThan(MAX_BODY);
    const { deps: d, calls } = pro();
    const response = await assessmentRoute(at('/x', 'POST', body), 'b', d);
    expect(response.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(
      (await assessmentRoute(at('/x', 'POST', 'x'.repeat(FINAL_MAX_BODY + 1)), 'b', d)).status,
    ).toBe(413);
  });

  it('maps a claim to its status', async () => {
    const claim = async (result: IssueResult) => {
      issued = result;
      return certificateRoute(at('/x', 'POST', '{"name":"A"}'), 'b', pro().deps);
    };
    const certificate = { id: 'c'.repeat(32) } as Certificate;
    expect((await claim({ status: 'issued', certificate })).status).toBe(200);
    expect((await claim({ status: 'bad_name' })).status).toBe(400);
    expect(
      (
        await claim({
          status: 'not_passed',
          grade: { percent: 60, letter: 'D', passed: false, gaps: [] },
        })
      ).status,
    ).toBe(409);
    expect((await claim({ status: 'not_found' })).status).toBe(404);
  });
});

describe('verifyRoute', () => {
  const certificate = {
    id: 'a'.repeat(32),
    book: 'b',
    title: 'The Book',
    percent: 88.5,
    letter: 'B' as const,
    hours: 135.4,
    credits: 3,
    name: 'Ada Lovelace',
    issuedAt: '2026-12-12T12:00:00.000Z',
  } as PublicCertificate;
  const deps = () => {
    const asked: string[] = [];
    return {
      asked,
      deps: {
        verify: (id: string) => {
          asked.push(id);
          return Promise.resolve(id === certificate.id ? certificate : null);
        },
      },
    };
  };
  const get = (method = 'GET') => new Request('https://site.example/api/verify/x', { method });

  it('shows a certificate to anyone, cached briefly', async () => {
    const response = await verifyRoute(get(), certificate.id, deps().deps);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=300');
    const body = await response.json<Record<string, unknown>>();
    expect(body).toEqual(certificate);
    expect(body).not.toHaveProperty('userId');
  });

  it('answers 404 for an unknown or malformed id, and 405 for writes', async () => {
    const missing = await verifyRoute(get(), 'b'.repeat(32), deps().deps);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'no certificate with this id' });
    expect((await verifyRoute(get(), '../x', deps().deps)).status).toBe(404);
    expect((await verifyRoute(get('POST'), certificate.id, deps().deps)).status).toBe(405);
  });
});

describe('quizPath', () => {
  const assignments: Record<string, { id: string }> = {
    'b/quiz': { id: 'b/quiz' },
  };
  const find = (book: string, slug: string) => assignments[`${book}/${slug}`];

  it('names a quiz by exactly its book and slug', () => {
    expect(quizPath(['b', 'quiz'], find)).toBe('b/quiz');
  });

  it('names nothing for an unknown id or a longer path', () => {
    expect(quizPath(['b', 'nope'], find)).toBeNull();
    expect(quizPath(['b', 'quiz', 'appeal'], find)).toBeNull();
    expect(quizPath(['b'], find)).toBeNull();
    expect(quizPath([], find)).toBeNull();
  });
});

describe('quizRoute', () => {
  const quiz = (over: Record<string, unknown> = {}) => {
    const calls: unknown[][] = [];
    return {
      calls,
      deps: {
        secret: SECRET as string | undefined,
        userId: () => Promise.resolve('u1' as string | null),
        sameOrigin: () => true,
        hasPro: () => Promise.resolve(true),
        known: () => true,
        open: (userId: string, id: string) => {
          calls.push(['open', userId, id]);
          return Promise.resolve({ status: 'not_found' as const });
        },
        submit: (userId: string, id: string, token: unknown, answers: unknown) => {
          calls.push(['submit', userId, id, token, answers]);
          return Promise.resolve({ status: 'invalid' as const });
        },
        ...over,
      },
    };
  };
  const at = (method = 'GET', body?: string) =>
    new Request('https://site.example/api/assignments/b/quiz', {
      method,
      ...(body === undefined ? {} : { body }),
    });

  it('opens the quiz and scores a submission for the signed-in Pro learner', async () => {
    const { deps, calls } = quiz({
      open: () => Promise.resolve({ status: 'wait', until: 'later', best: 80 }),
      submit: (...args: unknown[]) => {
        calls.push(['submit', ...args]);
        return Promise.resolve({ status: 'scored', score: 50, best: 80, correct: 1, asked: 2 });
      },
    });
    const opened = await quizRoute(at(), 'b/quiz', deps);
    expect(opened.status).toBe(200);
    expect(opened.headers.get('cache-control')).toBe('private, no-store');
    expect(await opened.json()).toEqual({ status: 'wait', until: 'later', best: 80 });
    const scored = await quizRoute(
      at('POST', JSON.stringify({ token: 't', answers: [1, 2] })),
      'b/quiz',
      deps,
    );
    expect(await scored.json()).toMatchObject({ status: 'scored', correct: 1, asked: 2 });
    expect(calls).toEqual([['submit', 'u1', 'b/quiz', 't', [1, 2]]]);
  });

  it('answers a missing bank as not open yet, not as an error', async () => {
    const { deps, calls } = quiz();
    const r = await quizRoute(at(), 'b/quiz', deps);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ status: 'not_found' });
    expect(calls).toEqual([['open', 'u1', 'b/quiz']]);
    const ignored = await quizRoute(at('POST', 'nope'), 'b/quiz', deps);
    expect(await ignored.json()).toEqual({ status: 'invalid' });
  });

  it('answers 401, 402, 403, 404, 405, 413 and 503 as the final does', async () => {
    const noPro = await quizRoute(
      at(),
      'b/quiz',
      quiz({ hasPro: () => Promise.resolve(false) }).deps,
    );
    expect(noPro.status).toBe(402);
    expect(await noPro.json()).toMatchObject({ plans: '/pricing' });
    const guest = quiz({ userId: () => Promise.resolve(null) }).deps;
    expect((await quizRoute(at(), 'b/quiz', guest)).status).toBe(401);
    const crossSite = quiz({ sameOrigin: () => false }).deps;
    expect((await quizRoute(at('POST', '{}'), 'b/quiz', crossSite)).status).toBe(403);
    const unknown = await quizRoute(at(), 'b/quiz', quiz({ known: () => false }).deps);
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ error: 'no such quiz' });
    expect((await quizRoute(at('PUT', '{}'), 'b/quiz', quiz().deps)).status).toBe(405);
    const big = at('POST', 'x'.repeat(FINAL_MAX_BODY + 1));
    expect((await quizRoute(big, 'b/quiz', quiz().deps)).status).toBe(413);
    const noSecret = quiz({ secret: undefined }).deps;
    const closed = await quizRoute(at(), 'b/quiz', noSecret);
    expect(closed.status).toBe(503);
    expect(await closed.json()).toEqual({ error: 'this is not open yet' });
  });

  it('reads nothing and opens nothing for a learner without Pro', async () => {
    const { deps, calls } = quiz({ hasPro: () => Promise.resolve(false) });
    await quizRoute(at('POST', '{"token":"t","answers":[]}'), 'b/quiz', deps);
    expect(calls).toEqual([]);
  });
});
