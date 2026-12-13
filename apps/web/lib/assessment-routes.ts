// The weekly challenge's and the final assessment's web edge, kept free of Cloudflare bindings
// so it is tested with plain doubles (lib/assessment.ts wires it to D1, R2 and the session).
// ActionSignedSet signs the set of questions served (ActionTokenSigner, ACTION_TOKEN_SECRET), so
// the server grades exactly what it served without storing it (Plan 6 ruling 3).
import type {
  ChallengeResult,
  ChallengeView,
  CourseFacts,
  CourseFactsInterface,
  CourseGradeView,
  FinalResult,
  FinalView,
  IssueResult,
  PublicCertificate,
  QuizResult,
  QuizView,
  SignedSetInterface,
} from '@arcadia/application';
import { ActionTokenSigner } from '@arcadia/platform';
import type { SiteBook } from './catalog-types';

export const CHALLENGE_TOKEN_SECONDS = 8 * 86_400;
export const FINAL_TOKEN_SECONDS = 86_400;
/** A quiz's set is good for a day, as the final's: one attempt a day. */
export const QUIZ_TOKEN_SECONDS = 86_400;
/** A challenge submission or a certificate claim: a token of 10 ids and 10 answers, or a name. */
export const MAX_BODY = 4 * 1024;
/**
 * A final submission: its token signs up to 40 ids of up to ~150 characters each, base64url,
 * so about 7 KB for a real book (M5 Plan 6 review, C1); 16 KB leaves room.
 */
export const FINAL_MAX_BODY = 16 * 1024;

export class ActionSignedSet implements SignedSetInterface {
  constructor(
    private readonly secret: string,
    private readonly nowSeconds: () => number,
  ) {}

  issue(
    kind: 'challenge' | 'final' | 'quiz',
    userId: string,
    scope: string,
    ids: readonly string[],
  ) {
    return new ActionTokenSigner(this.secret, this.nowSeconds).issue(kind, {
      ttlSeconds: {
        challenge: CHALLENGE_TOKEN_SECONDS,
        final: FINAL_TOKEN_SECONDS,
        quiz: QUIZ_TOKEN_SECONDS,
      }[kind],
      payload: { sub: userId, scope, ids: [...ids] },
    });
  }

  async open(token: string, kind: 'challenge' | 'final' | 'quiz', userId: string) {
    try {
      const body = await new ActionTokenSigner(this.secret, this.nowSeconds).verify(token, kind);
      const { sub, scope, ids } = body;
      const isSet =
        sub === userId &&
        typeof scope === 'string' &&
        Array.isArray(ids) &&
        ids.every((id) => typeof id === 'string');
      return isSet ? { scope, ids: ids } : null;
    } catch {
      return null;
    }
  }
}

/** Course facts from the build's catalog. */
export class CatalogFacts implements CourseFactsInterface {
  readonly #books: ReadonlyMap<string, SiteBook>;
  constructor(books: readonly SiteBook[]) {
    this.#books = new Map(books.map((b) => [b.slug, b]));
  }

  of(book: string): CourseFacts | null {
    const found = this.#books.get(book);
    if (!found?.course) return null;
    const { hours, credits, checks, lessonIds } = found.course;
    return {
      book: found.slug,
      title: found.title,
      lessonIds,
      checks,
      assignments: found.assignments.map((a) => ({ id: a.id, hours: a.hours })),
      hours,
      ...(credits === undefined ? {} : { credits }),
    };
  }
}

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

/** The parsed JSON body, undefined when it is not JSON; null when it is over `max`. */
export async function readBody(request: Request, max = MAX_BODY): Promise<unknown> {
  if (Number(request.headers.get('content-length') ?? 0) > max) return null;
  const text = await request.text();
  if (text.length > max) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export interface ChallengeRouteDeps {
  readonly secret: string | undefined;
  userId(request: Request): Promise<string | null>;
  sameOrigin(request: Request): boolean;
  open(userId: string): Promise<ChallengeView>;
  submit(userId: string, token: unknown, answers: unknown): Promise<ChallengeResult>;
}

/** GET this week's challenge; POST `{ token, answers }`. 401 guest, 503 no secret. */
export async function challengeRoute(
  request: Request,
  deps: ChallengeRouteDeps,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'POST') {
    return json({ error: 'method not allowed' }, 405);
  }
  if (request.method === 'POST' && !deps.sameOrigin(request)) {
    return json({ error: 'cross-site request' }, 403);
  }
  if (!deps.secret) return json({ error: 'the weekly challenge is not open yet' }, 503);
  const body = request.method === 'POST' ? await readBody(request) : undefined;
  if (body === null) return json({ error: 'too large' }, 413);
  const userId = await deps.userId(request);
  if (!userId) return json({ error: 'sign in first' }, 401);
  if (request.method === 'GET') return json(await deps.open(userId));
  const { token, answers } = (body ?? {}) as { token?: unknown; answers?: unknown };
  return json(await deps.submit(userId, token, answers));
}

export interface ProRouteDeps {
  userId(request: Request): Promise<string | null>;
  sameOrigin(request: Request): boolean;
  hasPro(userId: string): Promise<boolean>;
  /** Whether the book has a course (a course.yaml) on this site. */
  known(book: string): boolean;
}

/** A Gate refused for want of Pro carries the signed-in learner, as `lapsed`. */
type Gate =
  | { readonly response: Response; readonly lapsed?: string }
  | { readonly userId: string; readonly body: unknown };

const NO_PRO = { error: 'grades and certificates are part of Pro', plans: '/pricing' };

/**
 * What every Pro route checks, in order: the method, the origin of a write, the body's size,
 * the session (401), the book (404), then the plan (402, with the way to Pro).
 */
async function proGate(
  request: Request,
  book: string,
  methods: readonly string[],
  deps: ProRouteDeps,
  /** null: the route needs no secret; undefined: it needs one and none is set (503). */
  secret: string | undefined | null,
  maxBody = MAX_BODY,
  /** What a 404 says: the course routes name a course, the quiz route a quiz. */
  missing = 'no such course',
): Promise<Gate> {
  if (!methods.includes(request.method)) {
    return { response: json({ error: 'method not allowed' }, 405) };
  }
  const write = request.method === 'POST';
  if (write && !deps.sameOrigin(request))
    return { response: json({ error: 'cross-site request' }, 403) };
  if (secret === undefined || secret === '') {
    return { response: json({ error: 'this is not open yet' }, 503) };
  }
  const body = write ? await readBody(request, maxBody) : undefined;
  if (body === null) return { response: json({ error: 'too large' }, 413) };
  const userId = await deps.userId(request);
  if (!userId) return { response: json({ error: 'sign in first' }, 401) };
  if (!deps.known(book)) return { response: json({ error: missing }, 404) };
  if (!(await deps.hasPro(userId))) {
    return { response: json(NO_PRO, 402), lapsed: userId };
  }
  return { userId, body };
}

const field = (body: unknown, name: string): unknown =>
  body !== null && typeof body === 'object' ? (body as Record<string, unknown>)[name] : undefined;

export interface AssessmentRouteDeps extends ProRouteDeps {
  readonly secret: string | undefined;
  open(userId: string, book: string): Promise<FinalView>;
  submit(userId: string, book: string, token: unknown, answers: unknown): Promise<FinalResult>;
}

/** GET the final assessment (or why it is locked); POST `{ token, answers }` to score it. */
export async function assessmentRoute(
  request: Request,
  book: string,
  deps: AssessmentRouteDeps,
): Promise<Response> {
  const gate = await proGate(request, book, ['GET', 'POST'], deps, deps.secret, FINAL_MAX_BODY);
  if ('response' in gate) return gate.response;
  if (request.method === 'GET') return json(await deps.open(gate.userId, book));
  return json(
    await deps.submit(gate.userId, book, field(gate.body, 'token'), field(gate.body, 'answers')),
  );
}

export interface QuizRouteDeps extends ProRouteDeps {
  readonly secret: string | undefined;
  open(userId: string, assignmentId: string): Promise<QuizView>;
  submit(
    userId: string,
    assignmentId: string,
    token: unknown,
    answers: unknown,
  ): Promise<QuizResult>;
}

/**
 * The quiz an assignment path names: exactly `<book>/<slug>` of a listed assignment; null for
 * anything else (an unknown id, extra segments).
 */
export function quizPath(
  segments: readonly string[],
  find: (book: string, slug: string) => { id: string } | undefined,
): string | null {
  const [book, slug, ...rest] = segments;
  if (book === undefined || slug === undefined || rest.length > 0) return null;
  return find(book, slug)?.id ?? null;
}

/**
 * GET a quiz assignment (its questions and a signed token, or when it reopens, or that it is not
 * open yet); POST `{ token, answers }` to score it. The same checks as the final assessment;
 * `deps.known` says whether the path named a quiz (quizPath).
 */
export async function quizRoute(
  request: Request,
  assignmentId: string,
  deps: QuizRouteDeps,
): Promise<Response> {
  const gate = await proGate(
    request,
    assignmentId,
    ['GET', 'POST'],
    deps,
    deps.secret,
    FINAL_MAX_BODY,
    'no such quiz',
  );
  if ('response' in gate) return gate.response;
  if (request.method === 'GET') return json(await deps.open(gate.userId, assignmentId));
  return json(
    await deps.submit(
      gate.userId,
      assignmentId,
      field(gate.body, 'token'),
      field(gate.body, 'answers'),
    ),
  );
}

export interface GradeRouteDeps extends ProRouteDeps {
  describe(userId: string, book: string): Promise<CourseGradeView | null>;
  /** Their own certificate, read only for a learner without Pro. */
  mine(userId: string, book: string): Promise<PublicCertificate | null>;
}

/** GET the learner's course grade, its parts and their certificate, if claimed. */
export async function gradeRoute(
  request: Request,
  book: string,
  deps: GradeRouteDeps,
): Promise<Response> {
  const gate = await proGate(request, book, ['GET'], deps, null);
  if ('response' in gate) {
    if (gate.lapsed === undefined) return gate.response;
    return json({ ...NO_PRO, certificate: await deps.mine(gate.lapsed, book) }, 402);
  }
  return json(await deps.describe(gate.userId, book));
}

export interface CertificateRouteDeps extends ProRouteDeps {
  issue(userId: string, book: string, name: unknown): Promise<IssueResult>;
}

const CLAIM_STATUS = { issued: 200, bad_name: 400, not_found: 404, not_passed: 409 } as const;

/** POST `{ name }`: claims the certificate once the grade passes; a second claim returns it. */
export async function certificateRoute(
  request: Request,
  book: string,
  deps: CertificateRouteDeps,
): Promise<Response> {
  const gate = await proGate(request, book, ['POST'], deps, null);
  if ('response' in gate) return gate.response;
  const result = await deps.issue(gate.userId, book, field(gate.body, 'name'));
  return json(result, CLAIM_STATUS[result.status]);
}

export interface VerifyRouteDeps {
  /** null for an unknown or malformed id. */
  verify(id: string): Promise<PublicCertificate | null>;
}

/**
 * GET a certificate by its id, for anyone: name, course, credits, hours, grade and date, never
 * the account. One D1 read, cached five minutes; no session and no origin check.
 */
export async function verifyRoute(
  request: Request,
  id: string,
  deps: VerifyRouteDeps,
): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);
  const found = await deps.verify(id);
  if (!found) return json({ error: 'no certificate with this id' }, 404);
  return Response.json(found, { headers: { 'cache-control': 'public, max-age=300' } });
}
