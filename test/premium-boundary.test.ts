// Nothing premium in ASSETS (AGENTS.md). After `npm run content`, every lesson the access
// policy keeps locked has its body in .content/premium (bound for the private R2 bucket) and
// nowhere under public/, and every free lesson has its public file. A premium figure is
// inlined into its gated body, never copied to public/_figures. Practice answer keys go to
// .content/keys (bound for the private bucket) and reach no body a browser receives: checks are
// graded on the server.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { isGradedCourse } from '@arcadia/application';
import { CourseLoader, YamlOutlineStore } from '@arcadia/infrastructure';

const web = fileURLToPath(new URL('../apps/web', import.meta.url));
const catalogFile = join(web, '.content/catalog.json');

interface Body {
  practice?: { checks: unknown[] };
}

/** Every `.json` file under `dir`, with its path relative to it. */
const jsonFiles = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.json'))
    .map((e) => join(e.parentPath, e.name));

/** Every object key anywhere in a parsed JSON value. */
const keysIn = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap(keysIn)
    : value !== null && typeof value === 'object'
      ? Object.entries(value).flatMap(([k, v]) => [k, ...keysIn(v)])
      : [];

interface Catalog {
  books: { chapters: { lessons: { id: string; free: boolean }[] }[] }[];
}

describe.runIf(existsSync(catalogFile))('premium boundary', () => {
  const catalog = JSON.parse(readFileSync(catalogFile, 'utf8')) as Catalog;
  const lessons = catalog.books.flatMap((b) => b.chapters.flatMap((c) => c.lessons));
  const publicBody = (id: string) => join(web, 'public/_lessons', `${id}.json`);
  const premiumBody = (id: string) => join(web, '.content/premium', `${id}.json`);

  it('keeps locked lessons out of the static assets', () => {
    const locked = lessons.filter((l) => !l.free);
    expect(locked.length).toBeGreaterThan(0);
    for (const lesson of locked) {
      expect(existsSync(publicBody(lesson.id)), lesson.id).toBe(false);
      expect(existsSync(premiumBody(lesson.id)), lesson.id).toBe(true);
    }
  });

  it('publishes every free lesson and gates none of them', () => {
    for (const lesson of lessons.filter((l) => l.free)) {
      expect(existsSync(publicBody(lesson.id)), lesson.id).toBe(true);
      expect(existsSync(premiumBody(lesson.id)), lesson.id).toBe(false);
    }
  });

  it('inlines premium figures instead of linking them', () => {
    const dir = join(web, '.content/premium');
    const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) =>
      e.name.endsWith('.json'),
    );
    for (const file of files) {
      const body = readFileSync(join(file.parentPath, file.name), 'utf8');
      expect(body).not.toMatch(/figures\/[a-z0-9-]+\.svg/);
    }
  });

  const bodyDirs = [join(web, 'public/_lessons'), join(web, '.content/premium')];

  it('sends no answer or explanation to the browser', () => {
    for (const dir of bodyDirs) {
      for (const file of jsonFiles(dir)) {
        const keys = keysIn(JSON.parse(readFileSync(file, 'utf8')));
        expect(keys, file).not.toContain('answer');
        expect(keys, file).not.toContain('explain');
      }
    }
  });

  it('gives every lesson cards, so the daily review is never empty after it', () => {
    for (const lesson of lessons) {
      const keyFile = join(web, '.content/keys', `${lesson.id}.json`);
      expect(existsSync(keyFile), lesson.id).toBe(true);
      const key = JSON.parse(readFileSync(keyFile, 'utf8')) as { cards: unknown[] };
      expect(key.cards.length, lesson.id).toBeGreaterThan(0);
    }
  });

  const bankOf = (book: string) =>
    JSON.parse(readFileSync(join(web, '.content/cards', `${book}.json`), 'utf8')) as Record<
      string,
      { id: string; front: string; back: string }[]
    >;
  const bookOf = (id: string) => id.split('/')[0] as string;

  it('puts every lesson in its book’s private card bank, with unique card ids', () => {
    const ids = new Set<string>();
    for (const lesson of lessons) {
      const cards = bankOf(bookOf(lesson.id))[lesson.id] ?? [];
      expect(cards.length, lesson.id).toBeGreaterThan(0);
      for (const card of cards) {
        expect(card.id).toMatch(/^[^#]+#[0-9a-f]{8}$/);
        expect(card.id.startsWith(`${lesson.id}#`)).toBe(true);
        expect(ids.has(card.id), card.id).toBe(false);
        ids.add(card.id);
      }
    }
  });

  // A front can match a free lesson's own check (same question, public by design), so a leaked
  // bank is recognised by what only the bank holds: card ids, and answers long enough not to
  // coincide by chance.
  it('keeps premium lessons’ card ids and answers out of the static assets', () => {
    const publicText = readdirSync(join(web, 'public'), { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile() && /\.(json|html|js)$/.test(e.name))
      .map((e) => readFileSync(join(e.parentPath, e.name), 'utf8'))
      .join('\n');
    for (const lesson of lessons.filter((l) => !l.free)) {
      for (const card of bankOf(bookOf(lesson.id))[lesson.id] ?? []) {
        expect(publicText.includes(card.id), card.id).toBe(false);
        if (card.back.length >= 40) expect(publicText.includes(card.back), card.id).toBe(false);
      }
    }
  });

  // Assignments are Pro quizzes: the catalog lists their titles and hours; the questions exist
  // only in the private files and reach a learner through a signed set.
  const sources = join(web, '../../content/sources');
  const courses = readdirSync(sources, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(sources, e.name, 'course.yaml')))
    .map((e) => ({
      book: e.name,
      file: parse(readFileSync(join(sources, e.name, 'course.yaml'), 'utf8')) as {
        units: { lessons: string[]; assignments: string[] }[];
        assignments: Record<
          string,
          { reviewed: boolean; questions: { prompt: string; choices: string[]; quote: string }[] }
        >;
      },
    }));
  const listedIds = new Set(
    (catalog.books as { assignments?: { id: string }[] }[]).flatMap((b) =>
      (b.assignments ?? []).map((a) => a.id),
    ),
  );
  const freeLesson = new Map(lessons.map((l) => [l.id, l.free]));

  it('publishes a graded course’s reviewed quizzes privately and leaves every other one out', async () => {
    for (const { book, file } of courses) {
      // A half-approved book (or one with a week missing its quiz) publishes none of them, its
      // reviewed quizzes included: the same rule the build applies.
      const course = await new CourseLoader(sources).load(book);
      const outline = await new YamlOutlineStore(sources).load(book);
      const graded = course !== null && isGradedCourse(course, outline);
      for (const [id, a] of Object.entries(file.assignments)) {
        const privateFile = join(web, '.content/assignments', `${id}.json`);
        expect(listedIds.has(id), id).toBe(graded && a.reviewed);
        expect(existsSync(privateFile), id).toBe(graded && a.reviewed);
      }
    }
  });

  it('keeps quiz questions out of the static assets and the Worker’s catalog', () => {
    const exposed = [
      readFileSync(catalogFile, 'utf8'),
      ...readdirSync(join(web, 'public'), { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile() && /\.(json|html|js|txt)$/.test(e.name))
        .map((e) => readFileSync(join(e.parentPath, e.name), 'utf8')),
    ].join('\n');
    for (const { file } of courses) {
      // A quote is a sentence of its unit's lessons: public when one of them is free, so it is
      // looked for only when none is. A short choice ("Yes") matches anywhere, so it never is.
      const locked = new Set(
        file.units
          .filter((u) => !u.lessons.some((l) => freeLesson.get(l)))
          .flatMap((u) => u.assignments),
      );
      for (const [id, a] of Object.entries(file.assignments)) {
        const secrets = [
          ...a.questions.map((q) => q.prompt),
          ...(locked.has(id) ? a.questions.map((q) => q.quote) : []),
        ].filter((text) => text.length >= 20);
        for (const secret of secrets) expect(exposed.includes(secret), id).toBe(false);
      }
    }
  });

  it('keeps answer keys out of the static assets', () => {
    const paths = readdirSync(join(web, 'public'), { recursive: true }).map(String);
    expect(paths.filter((p) => /(^|\/)keys(\/|$)/.test(p))).toEqual([]);
  });

  it('writes a key for every lesson whose practice is shown', () => {
    let shown = 0;
    for (const dir of bodyDirs) {
      for (const file of jsonFiles(dir)) {
        const body = JSON.parse(readFileSync(file, 'utf8')) as Body;
        if (!body.practice) continue;
        shown += 1;
        const id = file.slice(dir.length + 1, -'.json'.length);
        const keyFile = join(web, '.content/keys', `${id}.json`);
        expect(existsSync(keyFile), id).toBe(true);
        const key = JSON.parse(readFileSync(keyFile, 'utf8')) as { checks: unknown[] };
        expect(key.checks.length, id).toBe(body.practice.checks.length);
      }
    }
    expect(shown).toBeGreaterThan(0);
  });

  it('writes the challenge and exam banks to the private output only', () => {
    const paths = readdirSync(join(web, 'public'), { recursive: true }).map(String);
    expect(paths.filter((p) => /(^|\/)(challenge|exam)(\/|$)/.test(p))).toEqual([]);
    const challenge = JSON.parse(
      readFileSync(join(web, '.content/challenge/learn-demo.json'), 'utf8'),
    ) as Record<string, { id: string; answer: number }[]>;
    const ids = Object.values(challenge)
      .flat()
      .map((c) => c.id);
    expect(ids).toHaveLength(6);
    for (const id of ids) expect(id).toMatch(/^learn-demo\/.+#\d+$/);
    const exam = JSON.parse(readFileSync(join(web, '.content/exam/learn-demo.json'), 'utf8')) as {
      id: string;
      prompt: string;
    }[];
    expect(exam).toHaveLength(4);
    for (const item of exam) expect(item.id).toMatch(/^learn-demo\/.+#e\d+$/);
    for (const dir of bodyDirs) {
      for (const file of jsonFiles(dir)) {
        const body = readFileSync(file, 'utf8');
        for (const item of exam) expect(body.includes(item.prompt), file).toBe(false);
      }
    }
  });

  it('lists the course facts of a book with a course.yaml', () => {
    const demo = (
      catalog as unknown as {
        books: {
          slug: string;
          course?: { checks: number; examItems: number; hours: number; lessonIds: string[] };
        }[];
      }
    ).books.find((b) => b.slug === 'learn-demo');
    expect(demo?.course).toMatchObject({ checks: 6, examItems: 4 });
    expect(demo?.course?.lessonIds).toHaveLength(2);
    expect(demo?.course?.hours).toBeGreaterThan(2);
  });
});
