// arcadia review's local server. It writes to the working tree, so only the author's own page may
// drive it: it listens on 127.0.0.1, answers only requests addressed to 127.0.0.1 or
// localhost on its port (a DNS-rebinding page arrives with its own Host), and every write
// needs the per-run token embedded in the page plus, when the browser sends one, a same-site
// Origin. A web page elsewhere can neither read the token nor forge the header.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ReviewCoursework, ReviewPractice, ReviewResult } from '@arcadia/application';
import { courseworkFromYaml, draftFromYaml } from '@arcadia/infrastructure';
import { renderReviewPage } from './review-page';
import type { ReviewServerInterface, RunningServer } from './interfaces/review-server.interface';

const MAX_BODY = 1_000_000;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const sameToken = (given: string, expected: string): boolean => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

/** Reads a JSON object body; past MAX_BODY it stops keeping bytes and answers 413. */
const readJson = (req: IncomingMessage): Promise<Record<string, unknown>> =>
  new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY) chunks.push(chunk);
    });
    req.on('end', () => {
      if (size > MAX_BODY) {
        reject(new HttpError(413, 'request too large'));
        return;
      }
      try {
        const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (typeof value !== 'object' || value === null) throw new Error('not an object');
        resolve(value as Record<string, unknown>);
      } catch {
        reject(new HttpError(400, 'body is not a JSON object'));
      }
    });
  });

export class ReviewServer implements ReviewServerInterface {
  constructor(
    private readonly review: ReviewPractice,
    private readonly coursework: ReviewCoursework,
    private readonly bookSlug: string,
    private readonly token: string,
  ) {}

  async listen(port: number): Promise<RunningServer> {
    const server = createServer((req, res) => {
      void this.#handle(server, req, res);
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
    const bound = (server.address() as AddressInfo).port;
    return {
      url: `http://127.0.0.1:${String(bound)}/`,
      close: () =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => {
            resolve();
          });
        }),
    };
  }

  async #handle(server: Server, req: IncomingMessage, res: ServerResponse): Promise<void> {
    const port = String((server.address() as AddressInfo).port);
    const origins = [`127.0.0.1:${port}`, `localhost:${port}`];
    try {
      if (!origins.includes(req.headers.host ?? '')) throw new HttpError(403, 'wrong host');
      if (req.method === 'GET' && req.url === '/') {
        await this.#page(res);
        return;
      }
      const route = /^\/api\/(assignment\/)?(approve|edit|drop)$/.exec(req.url ?? '');
      if (req.method !== 'POST' || !route) throw new HttpError(404, 'not found');
      const origin = req.headers.origin;
      if (origin !== undefined && !origins.some((o) => origin === `http://${o}`)) {
        throw new HttpError(403, 'cross-site request');
      }
      if (!sameToken(String(req.headers['x-review-token'] ?? ''), this.token)) {
        throw new HttpError(403, 'missing or wrong review token');
      }
      const body = await readJson(req);
      const action = route[2] as string;
      const result = route[1]
        ? await this.#actOnAssignment(action, body)
        : await this.#act(action, body);
      this.#json(res, result.ok ? 200 : 400, result);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      this.#json(res, status, { ok: false, problems: [(error as Error).message] });
    }
  }

  async #act(action: string, body: Record<string, unknown>): Promise<ReviewResult> {
    const lessonId = body.lessonId;
    if (typeof lessonId !== 'string') throw new HttpError(400, 'lessonId is missing');
    if (action === 'drop') return this.review.drop(this.bookSlug, lessonId);
    const yaml = typeof body.yaml === 'string' ? body.yaml : undefined;
    if (action === 'approve' && yaml === undefined)
      return this.review.approve(this.bookSlug, lessonId);
    let draft;
    try {
      draft = draftFromYaml(yaml ?? '');
    } catch (error) {
      return { ok: false, problems: [(error as Error).message] };
    }
    if (action === 'approve') return this.review.approve(this.bookSlug, lessonId, draft);
    return this.review.edit(this.bookSlug, { lessonId, reviewed: false, ...draft });
  }

  async #actOnAssignment(action: string, body: Record<string, unknown>): Promise<ReviewResult> {
    const id = body.id;
    if (typeof id !== 'string') throw new HttpError(400, 'id is missing');
    if (action === 'drop') return this.coursework.drop(this.bookSlug, id);
    const yaml = typeof body.yaml === 'string' ? body.yaml : undefined;
    if (action === 'approve' && yaml === undefined) {
      return this.coursework.approve(this.bookSlug, id);
    }
    let draft;
    try {
      draft = courseworkFromYaml(yaml ?? '');
    } catch (error) {
      return { ok: false, problems: [(error as Error).message] };
    }
    return action === 'approve'
      ? this.coursework.approve(this.bookSlug, id, draft)
      : this.coursework.edit(this.bookSlug, id, draft);
  }

  async #page(res: ServerResponse): Promise<void> {
    const nonce = randomBytes(16).toString('base64');
    const html = renderReviewPage(
      this.bookSlug,
      await this.review.queue(this.bookSlug),
      await this.coursework.queue(this.bookSlug),
      this.token,
      nonce,
    );
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-frame-options': 'DENY',
      'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'`,
    });
    res.end(html);
  }

  #json(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  }
}
