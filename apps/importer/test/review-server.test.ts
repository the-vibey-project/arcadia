import { request } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ReviewCoursework, ReviewPractice } from '@arcadia/application';
import { PracticePolicy, QuizPolicy } from '@arcadia/domain';
import type { CourseworkOutline, QuizDraft } from '@arcadia/domain';
import {
  courseworkToYaml,
  FsEnrichCache,
  FsLessonSource,
  PracticeLoader,
  YamlCourseStore,
  YamlOutlineStore,
  YamlPracticeStore,
} from '@arcadia/infrastructure';
import { QuizDraftSchema } from '@arcadia/infrastructure/enrich';
import { ReviewServer } from '../src/review/review-server';
import type { RunningServer } from '../src/review/interfaces/review-server.interface';

const TOKEN = 'a'.repeat(64);

const PRACTICE = `contract: arcadia.practice/v2
lessons:
  b/one/a:
    reviewed: false
    summary: A recap.
    checks:
      - prompt: Which?
        choices: [A, B]
        answer: 0
        explain: A.
    cards:
      - front: F
        back: B
        quote: Grace comes first, before anything we do.
    exam: []
`;

const OUTLINE: CourseworkOutline = {
  units: [
    {
      week: 1,
      title: 'Retrieval <i>practice</i>',
      lessons: ['b/one/a'],
      assignment: {
        id: 'b/explain',
        title: 'Explain',
        brief: 'Explain it. <script>alert(3)</script>',
      },
    },
  ],
};

/**
 * A quiz on the one lesson, the right choice of question n at position n mod 3 and between a
 * shorter and a longer wrong choice, so it is never the longest nor the shortest.
 */
const QUIZ: QuizDraft = {
  kind: 'quiz',
  title: 'Check <em>yourself</em>',
  hours: 0.5,
  scenario: 'Sam rereads <b>notes</b>.',
  questions: Array.from({ length: 6 }, (_, i) => ({
    prompt: `Question ${String(i + 1)} <i>why</i>?`,
    choices: [0, 1, 2].map((c) => {
      if (c === i % 3) return `Right ${String(i + 1)} <s>`;
      return c === (i + 1) % 3 ? `No ${String(i + 1)}` : `Wrong choice number ${String(i + 1)}`;
    }),
    answer: i % 3,
    quote: 'Grace comes first, before anything we do.',
  })),
};

const asShown = (draft: QuizDraft, change: (text: string) => string = (t) => t) =>
  change(courseworkToYaml(draft));

const setup = async (assignment: QuizDraft = QUIZ) => {
  const repo = await mkdtemp(join(tmpdir(), 'learn-review-'));
  const generated = join(repo, 'generated');
  const sources = join(repo, 'sources');
  await mkdir(join(generated, 'b/lessons'), { recursive: true });
  await mkdir(join(sources, 'b'), { recursive: true });
  await writeFile(
    join(generated, 'b/lessons/a.md'),
    '---\nid: a\n---\n\n# A <script>alert(1)</script>\n\nGrace comes first, before anything we do. <script>alert(2)</script>\n',
  );
  await writeFile(
    join(generated, 'b/manifest.json'),
    JSON.stringify({
      chapters: [
        {
          index: 0,
          lessons: [{ id: 'b/one/a', index: 0, title: 'A <b>bold</b>', file: 'lessons/a.md' }],
        },
      ],
    }),
  );
  await writeFile(join(sources, 'b/practice.yaml'), PRACTICE);
  const review = new ReviewPractice(
    new FsLessonSource(generated),
    new YamlPracticeStore(sources),
    new FsEnrichCache(sources),
    new PracticePolicy(),
  );
  await new YamlOutlineStore(sources).save('b', OUTLINE);
  await new YamlCourseStore(sources).add('b', OUTLINE, 'b/explain', assignment);
  // Quizzes meet the real QuizPolicy.
  const coursework = new ReviewCoursework(
    new FsLessonSource(generated),
    new PracticeLoader(sources),
    new YamlCourseStore(sources),
    new YamlOutlineStore(sources),
    new FsEnrichCache(sources, 'quiz-cache.json', QuizDraftSchema),
    new QuizPolicy(),
  );
  const running = await new ReviewServer(review, coursework, 'b', TOKEN).listen(0);
  return {
    running,
    file: join(sources, 'b/practice.yaml'),
    course: join(sources, 'b/course.yaml'),
  };
};

let running: RunningServer | undefined;
afterEach(async () => {
  await running?.close();
  running = undefined;
});

interface Sent {
  status: number;
  body: string;
  headers: Record<string, string | string[] | undefined>;
}

const send = (
  url: string,
  opts: { method?: string; path?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<Sent> => {
  const { port } = new URL(url);
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: Number(port),
        method: opts.method ?? 'GET',
        path: opts.path ?? '/',
        headers: { host: `127.0.0.1:${port}`, ...opts.headers },
      },
      (res) => {
        let body = '';
        res.on('data', (chunk: Buffer) => (body += chunk.toString()));
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, body, headers: res.headers });
        });
      },
    );
    req.on('error', reject);
    req.end(opts.body);
  });
};

const post = (url: string, path: string, payload: unknown, headers: Record<string, string> = {}) =>
  send(url, {
    method: 'POST',
    path,
    body: JSON.stringify(payload),
    headers: { 'content-type': 'application/json', 'x-review-token': TOKEN, ...headers },
  });

describe('ReviewServer', () => {
  it('serves the page with the lesson beside its draft', async () => {
    const s = await setup();
    running = s.running;
    const page = await send(s.running.url);
    expect(page.status).toBe(200);
    expect(page.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(page.headers['content-security-policy']).toContain("default-src 'none'");
    expect(page.body).toContain('Grace comes first, before anything we do.');
    expect(page.body).toContain('quote: Grace comes first, before anything we do.');
    expect(page.body).toContain(TOKEN);
    expect(page.body).not.toContain('<script>alert');
    expect(page.body).toContain('&lt;script&gt;alert(2)&lt;/script&gt;');
    expect(page.body).toContain('A &lt;b&gt;bold&lt;/b&gt;');
  });

  it('binds to 127.0.0.1 only', async () => {
    const s = await setup();
    running = s.running;
    expect(s.running.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
  });

  it('refuses a foreign Host', async () => {
    const s = await setup();
    running = s.running;
    const res = await send(s.running.url, { headers: { host: 'evil.example:80' } });
    expect(res.status).toBe(403);
    const port = new URL(s.running.url).port;
    expect((await send(s.running.url, { headers: { host: `localhost:${port}` } })).status).toBe(
      200,
    );
  });

  it('refuses a write without the token', async () => {
    const s = await setup();
    running = s.running;
    const missing = await send(s.running.url, {
      method: 'POST',
      path: '/api/approve',
      body: JSON.stringify({ lessonId: 'b/one/a' }),
    });
    expect(missing.status).toBe(403);
    const wrong = await post(
      s.running.url,
      '/api/approve',
      { lessonId: 'b/one/a' },
      { 'x-review-token': 'b'.repeat(64) },
    );
    expect(wrong.status).toBe(403);
    expect(await readFile(s.file, 'utf8')).toBe(PRACTICE);
  });

  it('refuses a cross-site Origin', async () => {
    const s = await setup();
    running = s.running;
    const res = await post(
      s.running.url,
      '/api/approve',
      { lessonId: 'b/one/a' },
      { origin: 'https://evil.example' },
    );
    expect(res.status).toBe(403);
    expect(await readFile(s.file, 'utf8')).toBe(PRACTICE);
  });

  it('approves through the API', async () => {
    const s = await setup();
    running = s.running;
    const origin = s.running.url.replace(/\/$/, '');
    const res = await post(s.running.url, '/api/approve', { lessonId: 'b/one/a' }, { origin });
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ ok: true });
    expect(await readFile(s.file, 'utf8')).toContain('reviewed: true');
  });

  it('approves the draft as shown, unsaved edits included', async () => {
    const s = await setup();
    running = s.running;
    const shown = PRACTICE.split('\n')
      .slice(4)
      .join('\n')
      .replace(/^ {4}/gm, '')
      .replace('A recap.', 'Approved as shown.');
    const res = await post(s.running.url, '/api/approve', { lessonId: 'b/one/a', yaml: shown });
    expect(res.status).toBe(200);
    const text = await readFile(s.file, 'utf8');
    expect(text).toContain('Approved as shown.');
    expect(text).toContain('reviewed: true');
  });

  it('returns problems for an invalid edit', async () => {
    const s = await setup();
    running = s.running;
    const badAnswer = PRACTICE.split('\n')
      .slice(4)
      .join('\n')
      .replace(/^ {4}/gm, '')
      .replace('answer: 0', 'answer: 7');
    const res = await post(s.running.url, '/api/edit', { lessonId: 'b/one/a', yaml: badAnswer });
    expect(res.status).toBe(400);
    expect(JSON.parse(res.body)).toEqual({
      ok: false,
      problems: [expect.stringMatching(/answer 7/)],
    });
    const badShape = await post(s.running.url, '/api/edit', {
      lessonId: 'b/one/a',
      yaml: 'summary: [',
    });
    expect(badShape.status).toBe(400);
    expect(await readFile(s.file, 'utf8')).toBe(PRACTICE);
  });

  it('saves a valid edit and drops an entry', async () => {
    const s = await setup();
    running = s.running;
    const edited = PRACTICE.split('\n')
      .slice(4)
      .join('\n')
      .replace(/^ {4}/gm, '')
      .replace('A recap.', 'A better recap.');
    expect(
      (await post(s.running.url, '/api/edit', { lessonId: 'b/one/a', yaml: edited })).status,
    ).toBe(200);
    expect(await readFile(s.file, 'utf8')).toContain('A better recap.');
    expect((await post(s.running.url, '/api/drop', { lessonId: 'b/one/a' })).status).toBe(200);
    expect(await readFile(s.file, 'utf8')).not.toContain('b/one/a');
  });

  it('answers bad requests without writing', async () => {
    const s = await setup();
    running = s.running;
    expect((await send(s.running.url, { path: '/nope' })).status).toBe(404);
    expect((await post(s.running.url, '/api/nope', { lessonId: 'b/one/a' })).status).toBe(404);
    expect((await post(s.running.url, '/api/approve', { lessonId: 'b/missing' })).status).toBe(400);
    expect((await post(s.running.url, '/api/approve', { lesson: 1 })).status).toBe(400);
    const notJson = await send(s.running.url, {
      method: 'POST',
      path: '/api/drop',
      body: '{nope',
      headers: { 'x-review-token': TOKEN },
    });
    expect(notJson.status).toBe(400);
    const huge = await post(s.running.url, '/api/edit', {
      lessonId: 'b/one/a',
      yaml: 'x'.repeat(1_100_000),
    });
    expect(huge.status).toBe(413);
    expect(await readFile(s.file, 'utf8')).toBe(PRACTICE);
  });

  describe('assignments', () => {
    const ID = { id: 'b/explain' };

    it('lists each unreviewed assignment with its unit, brief and lessons', async () => {
      const s = await setup();
      running = s.running;
      const page = (await send(s.running.url)).body;
      expect(page).toContain('<section data-assignment="b/explain">');
      expect(page).toContain('Retrieval &lt;i&gt;practice&lt;/i&gt;');
      expect(page).toContain('Explain it. &lt;script&gt;alert(3)&lt;/script&gt;');
      expect(page).toContain('A &lt;b&gt;bold&lt;/b&gt;');
      expect(page).not.toMatch(/<script>alert/);
      expect(page).toContain('2 drafts waiting');
    });

    it('approves the stored draft when no text is sent', async () => {
      const s = await setup();
      running = s.running;
      expect((await post(s.running.url, '/api/assignment/approve', ID)).status).toBe(200);
      expect(await readFile(s.course, 'utf8')).toContain('reviewed: true');
    });

    it('refuses an edit that does not parse or fails the policy', async () => {
      const s = await setup();
      running = s.running;
      const before = await readFile(s.course, 'utf8');
      const broken = await post(s.running.url, '/api/assignment/edit', { ...ID, yaml: 'title: [' });
      expect(broken.status).toBe(400);
      expect(JSON.parse(broken.body)).toMatchObject({ ok: false });
      const bad = await post(s.running.url, '/api/assignment/edit', {
        ...ID,
        yaml: asShown(QUIZ, (t) => t.replace('hours: 0.5', 'hours: 5')),
      });
      expect(bad.status).toBe(400);
      expect(JSON.parse(bad.body)).toEqual({
        ok: false,
        problems: ['hours 5 is outside 0.25 to 2'],
      });
      const unknown = await post(s.running.url, '/api/assignment/edit', {
        id: 'b/none',
        yaml: asShown(QUIZ),
      });
      expect(unknown.status).toBe(400);
      expect((await post(s.running.url, '/api/assignment/approve', { id: 'b/none' })).status).toBe(
        400,
      );
      expect((await post(s.running.url, '/api/assignment/drop', {})).status).toBe(400);
      expect(await readFile(s.course, 'utf8')).toBe(before);
    });

    it('the assignment routes need the token, the host and a same-site origin', async () => {
      const s = await setup();
      running = s.running;
      const before = await readFile(s.course, 'utf8');
      const path = '/api/assignment/drop';
      const noToken = await send(s.running.url, {
        method: 'POST',
        path,
        body: JSON.stringify(ID),
      });
      expect(noToken.status).toBe(403);
      const wrong = await post(s.running.url, path, ID, { 'x-review-token': 'b'.repeat(64) });
      expect(wrong.status).toBe(403);
      const foreign = await post(s.running.url, path, ID, { host: 'evil.example:80' });
      expect(foreign.status).toBe(403);
      const cross = await post(s.running.url, path, ID, { origin: 'https://evil.example' });
      expect(cross.status).toBe(403);
      expect(await readFile(s.course, 'utf8')).toBe(before);
    });
  });
  describe('quizzes', () => {
    const ID = { id: 'b/explain' };

    it('shows the scenario, each question with its right choice marked, and its quote', async () => {
      const s = await setup();
      running = s.running;
      const page = (await send(s.running.url)).body;
      expect(page).toContain('<section data-assignment="b/explain">');
      expect(page).toContain('Check &lt;em&gt;yourself&lt;/em&gt;');
      expect(page).toContain('b/explain (quiz)');
      expect(page).toContain('Sam rereads &lt;b&gt;notes&lt;/b&gt;.');
      expect(page).toContain('Question 1 &lt;i&gt;why&lt;/i&gt;?');
      const right = [...page.matchAll(/<li class="right">(.*?)<\/li>/g)].map((m) => m[1]);
      expect(right).toHaveLength(6);
      right.forEach((text, i) => {
        expect(text).toContain(`Right ${String(i + 1)} &lt;s&gt;`);
      });
      expect(page).toContain('<li>No 1</li>');
      expect(
        page.match(
          /<blockquote class="quote">Grace comes first, before anything we do\.<\/blockquote>/g,
        ),
      ).toHaveLength(6);
      expect(page).not.toMatch(/<b>notes|<i>why|<em>yourself|<s>/);
      expect(page).toContain('quote: Grace comes first, before anything we do.');
    });

    it('approves, edits and drops a quiz through its YAML, under the real policy', async () => {
      const s = await setup();
      running = s.running;
      const before = await readFile(s.course, 'utf8');
      const misquoted = asShown(QUIZ, (t) =>
        t.replace(
          'Grace comes first, before anything we do.',
          'Grace comes last, before anything we do.',
        ),
      );
      const bad = await post(s.running.url, '/api/assignment/edit', { ...ID, yaml: misquoted });
      expect(bad.status).toBe(400);
      expect(JSON.parse(bad.body)).toEqual({
        ok: false,
        problems: ['question 1: quote is not in the lesson'],
      });
      expect(await readFile(s.course, 'utf8')).toBe(before);
      const better = asShown(QUIZ, (t) => t.replace('Sam rereads', 'Sam rereads twice'));
      expect(
        (await post(s.running.url, '/api/assignment/edit', { ...ID, yaml: better })).status,
      ).toBe(200);
      let text = await readFile(s.course, 'utf8');
      expect(text).toContain('Sam rereads twice');
      expect(text).toContain('reviewed: false');
      expect(
        (await post(s.running.url, '/api/assignment/approve', { ...ID, yaml: better })).status,
      ).toBe(200);
      text = await readFile(s.course, 'utf8');
      expect(text).toContain('reviewed: true');
      expect((await post(s.running.url, '/api/assignment/drop', ID)).status).toBe(200);
      expect(await readFile(s.course, 'utf8')).not.toContain('b/explain');
    });

    it("refuses an edit that copies the lesson's practice check", async () => {
      const s = await setup();
      running = s.running;
      const before = await readFile(s.course, 'utf8');
      // practice.yaml's one check asks "Which?".
      const copied = asShown(QUIZ, (t) => t.replace('Question 1 <i>why</i>?', 'WHICH?'));
      const res = await post(s.running.url, '/api/assignment/edit', { ...ID, yaml: copied });
      expect(res.status).toBe(400);
      expect(JSON.parse(res.body)).toEqual({
        ok: false,
        problems: [
          "question 1: its prompt copies a practice question of the unit's lessons; write a new question rather than reuse the lesson's practice question",
        ],
      });
      expect(await readFile(s.course, 'utf8')).toBe(before);
    });
  });
});
