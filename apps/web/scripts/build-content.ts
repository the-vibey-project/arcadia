// Build step (runs before `vite build` and `vite dev`): compiles content/generated into
// .content/catalog.json. Markdown is parsed here, on the build machine, never in the
// Worker, where every request has 10 ms of CPU. Lessons the access policy does not make
// free keep their titles in the catalog and their bodies go to .content/premium/<id>.json,
// outside public/, so premium text never reaches ASSETS: scripts/publish-premium.ts puts
// them in the private R2 bucket, and /api/lessons serves them to Pro members only.
// Each free lesson's body goes to public/_lessons/<id>.json, not into the catalog: the
// catalog is bundled into the Worker (3 MiB limit), a body file is a static asset.
// Published audio is listed separately in .content/media.json, the only content the
// Worker's media route imports, so the catalog's lesson HTML stays out of the Worker.
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileLesson } from './lesson-markdown';
import { faviconSvg, themeCss } from './theme';
import { slidesFor } from './slides';
import { coverSvg, feedTemplate } from './podcast-feed';
import { ogCardSvg } from './og-card';
import { llmsDoc, sitemapEntries } from './search-files';
import { keyFileToWrite } from './indexnow';
import { SITE, SITE_ORIGIN } from '../lib/site';
import { SiteConfigLoader } from '@arcadia/infrastructure';
import sharpModule from 'sharp';

/** The two calls the cover step makes. sharp 0.35's ESM types read as `unknown` here. */
type Sharp = (input: Buffer) => {
  jpeg(options: { quality: number }): { toFile(path: string): Promise<unknown> };
};
const sharp = sharpModule as Sharp;
import {
  AccessPolicy,
  CourseHours,
  OriginalUrls,
  PracticePolicy,
  SearchText,
  type LessonPractice,
} from '@arcadia/domain';
import { essayTitles, matchEssays } from './essay-originals';
import {
  CatalogLoader,
  CourseLoader,
  PracticeLoader,
  YamlDeckStore,
  YamlOutlineStore,
  bodyOf,
} from '@arcadia/infrastructure';
import type {
  LessonBody,
  SiteAssignment,
  SiteBook,
  SiteCatalog,
  SiteChapter,
  SiteLesson,
  SiteSession,
} from '../lib/catalog-types';
import {
  checkIdOf,
  isGradedCourse,
  practiceKeyOf,
  publishedAssignments,
  type QuizItem,
  type Card,
  type Course,
  type GroupGuide,
  type MediaEntry,
  type MediaIndexFile,
} from '@arcadia/application';

/** A course's shelf: the category its book.yaml names, or the site's first. */
function categoryFor(book: string, category: string | undefined): string {
  const ids = SITE.categories.map((c) => c.id);
  const id = category ?? ids[0];
  if (id === undefined || !ids.includes(id)) {
    throw new Error(
      `${book}/book.yaml: category "${String(category)}" is not one of arcadia.config.ts's categories (${ids.join(', ')})`,
    );
  }
  return id;
}

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
// Fails the build, before anything else, on a misspelt or invalid setting in arcadia.config.ts,
// then hands the checked settings to vite.config.ts (its build-time constants) as JSON.
const checkedSite = await new SiteConfigLoader().load(join(repo, 'arcadia.config.ts'));
await mkdir(join(repo, 'apps/web/.content'), { recursive: true });
await writeFile(
  join(repo, 'apps/web/.content/site.json'),
  `${JSON.stringify(checkedSite, null, 2)}\n`,
);
// The site's colours: CSS variables for app/globals.css, and the favicon.
await writeFile(join(repo, 'apps/web/.content/theme.css'), themeCss(checkedSite.theme));
await mkdir(join(repo, 'apps/web/public'), { recursive: true });
await writeFile(join(repo, 'apps/web/public/favicon.svg'), faviconSvg(checkedSite.theme));
const generated = join(repo, 'content/generated');
const out = join(repo, 'apps/web/.content/catalog.json');
const mediaOut = join(repo, 'apps/web/.content/media.json');
// One private podcast feed template per narrated course, built into the Worker (never public/),
// and its generated cover, a public image like any book cover (scripts/podcast-feed.ts).
const podcastOut = join(repo, 'apps/web/.content/podcast.json');
const coversOut = join(repo, 'apps/web/public/podcast');
const coverTitles = join(repo, 'apps/web/.content/podcast-covers.json');
// What search engines and AI answer engines read (scripts/search-files.ts), and each course's
// social card (scripts/og-card.ts): public, generated, never committed. They name production in
// every build: a preview build is kept out of search by its noindex header instead.
const publicOut = join(repo, 'apps/web/public');
const ogOut = join(repo, 'apps/web/public/og');
const ogTexts = join(repo, 'apps/web/.content/og-cards.json');
// What the build gate holds the prerendered pages to (lib/seo-check.ts, assertGuarded): private,
// beside the catalog, never under public/.
const guardOut = join(repo, 'apps/web/.content/seo-guard.json');
/** App screens: prerendered, but no one's search result. */
const APP_SCREENS = ['/account', '/review', '/challenge', '/playground'];
const bodiesOut = join(repo, 'apps/web/public/_lessons');
// Premium lesson bodies: never under public/, uploaded to R2 by scripts/publish-premium.ts.
const premiumOut = join(repo, 'apps/web/.content/premium');
// Practice answer keys, free lessons' included: never under public/, uploaded to R2 by
// scripts/publish-premium.ts and read only by the server that grades an answer.
const keysOut = join(repo, 'apps/web/.content/keys');
// Each book's flashcards for the daily review, free lessons' included: never under public/,
// uploaded to R2 as cards/<book>.json and read only by the signed-in review routes.
const cardsOut = join(repo, 'apps/web/.content/cards');
// Each book's reviewed checks (the weekly challenge) and exam items (the final assessment), with
// their answers: never under public/, uploaded to R2 as challenge/<book>.json and exam/<book>.json.
const challengeOut = join(repo, 'apps/web/.content/challenge');
const examOut = join(repo, 'apps/web/.content/exam');
// Reviewed assignments, prompt and keys together: never under public/, uploaded to R2 as
// assignments/<id>.json; /api/assignments serves Pro learners the public part only.
const assignmentsOut = join(repo, 'apps/web/.content/assignments');
// Free lessons' figures: the only drawings in the static assets.
const figuresOut = join(repo, 'apps/web/public/_figures');
// Rebuilt from scratch each time, so a lesson that stops being free loses its files.
await rm(bodiesOut, { recursive: true, force: true });
await rm(figuresOut, { recursive: true, force: true });
await rm(premiumOut, { recursive: true, force: true });
await rm(keysOut, { recursive: true, force: true });
await rm(cardsOut, { recursive: true, force: true });
await rm(challengeOut, { recursive: true, force: true });
await rm(examOut, { recursive: true, force: true });
await rm(assignmentsOut, { recursive: true, force: true });
const media: MediaEntry[] = [];
const cardBanks = new Map<string, Record<string, Card[]>>();
const challengeBanks = new Map<string, Record<string, QuizItem[]>>();
const examBanks = new Map<string, QuizItem[]>();

/**
 * A lesson's cards with stable ids (Plan 4 ruling 2): `<lessonId>#` and the first 8 hex digits
 * of SHA-256(front), so editing a card's back keeps its review history and editing its front
 * starts it afresh. A repeated front within a lesson is kept once.
 */
function cardsOf(lessonId: string, practice: LessonPractice): Card[] {
  const byId = new Map<string, Card>();
  for (const { front, back } of practice.cards) {
    const hash = createHash('sha256').update(front).digest('hex').slice(0, 8);
    const id = `${lessonId}#${hash}`;
    if (!byId.has(id)) byId.set(id, { id, front, back });
  }
  return [...byId.values()];
}
// Unreviewed practice never ships; set this only to preview drafts on your own machine.
const showDrafts = process.env.ARCADIA_SHOW_DRAFTS === '1';

interface ManifestLesson {
  id: string;
  index: number;
  title: string;
  minutes: number;
  file: string;
}
interface Manifest {
  bookSlug: string;
  title: string;
  generatedOn: string;
  rights: { text: 'excerpt' | 'full' };
  /** Absent in manifests written before it existed: the first chapter is free. */
  access?: { free: 'first-chapter' | 'all' };
  chapters: {
    id: string;
    index: number;
    title: string;
    lessons: ManifestLesson[];
    /** The staged file's number, for books split across files (docs, audiobooks). */
    sourceKey?: string;
  }[];
}

const searchText = new SearchText({ blockTraining: SITE.crawlers.blockTraining });
/** Openings of locked lessons' summaries, which no prerendered page may carry (lib/seo-check.ts). */
const lockedSummaries: string[] = [];
const originalUrls = new OriginalUrls();

/**
 * Where each lesson was published first, when its book says (SEO spec, decisions 1 and 5): the
 * portfolio essay with the lesson's title, or the docs page its chapter was staged from. Throws
 * naming the lesson or chapter it cannot place, so no copied lesson quietly claims itself.
 */
async function originalsFor(
  slug: string,
  manifest: Manifest,
  original: { readonly base: string; readonly match: 'essay-file' | 'catalog-file' } | undefined,
  loader: CatalogLoader,
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  if (original === undefined) return found;
  if (original.match === 'essay-file') {
    const lessons = manifest.chapters.flatMap((c) => c.lessons);
    const files = await essayTitles(join(repo, 'content/sources', slug, 'manuscript'));
    for (const [id, file] of matchEssays(lessons, files)) {
      found.set(id, originalUrls.essay(original.base, file));
    }
    return found;
  }
  const files = (await loader.catalog()).books[slug]?.files ?? [];
  for (const chapter of manifest.chapters) {
    const url = originalUrls.doc(original.base, files, chapter.sourceKey, chapter.id);
    for (const lesson of chapter.lessons) found.set(lesson.id, url);
  }
  return found;
}

const last = (id: string) => id.split('/').at(-1) as string;

/**
 * Publishes a free lesson's figures to public/_figures/<book>/ and points its HTML there.
 * The import wrote them as ../../figures/<name>.svg, beside the lessons. Each image gets the
 * drawing's own width and height, so the page holds its place while it loads. A figure the
 * lesson names and the import did not draw fails the build.
 */
async function publishFigures(html: string, slug: string, bookDir: string): Promise<string> {
  const names = new Set(
    [...html.matchAll(/"\.\.\/\.\.\/figures\/([a-z0-9-]+\.svg)"/g)].map((m) => m[1] as string),
  );
  let out = html;
  for (const name of names) {
    const svg = await readFile(join(bookDir, 'figures', name), 'utf8');
    const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
    const target = join(figuresOut, slug, name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, svg);
    const size = box
      ? ` width="${String(Math.round(Number(box[1])))}" height="${String(Math.round(Number(box[2])))}"`
      : '';
    out = out
      .replaceAll(`<img src="../../figures/${name}"`, `<img${size} src="/_figures/${slug}/${name}"`)
      .replaceAll(`"../../figures/${name}"`, `"/_figures/${slug}/${name}"`);
  }
  return out;
}

/**
 * A premium lesson's figures, written into its HTML as data URIs: the static assets are
 * public, so a figure from a paid chapter must travel inside the gated body instead.
 */
async function inlineFigures(html: string, bookDir: string): Promise<string> {
  let out = html;
  for (const [ref, name] of html.matchAll(/"\.\.\/\.\.\/figures\/([a-z0-9-]+\.svg)"/g)) {
    const svg = await readFile(join(bookDir, 'figures', name as string));
    out = out.replaceAll(ref, `"data:image/svg+xml;base64,${svg.toString('base64')}"`);
  }
  return out;
}

/**
 * Loads and validates practice.yaml; a broken check, an unknown lesson, or a card or exam item
 * quoting text the lesson does not contain fails the build.
 */
async function practiceFor(
  slug: string,
  manifest: Manifest,
  dir: string,
): Promise<Map<string, LessonPractice>> {
  const files = new Map(manifest.chapters.flatMap((c) => c.lessons.map((l) => [l.id, l.file])));
  const policy = new PracticePolicy();
  const entries = await new PracticeLoader(join(repo, 'content/sources')).load(slug);
  for (const entry of entries) {
    const file = files.get(entry.lessonId);
    const problems =
      file === undefined
        ? ['no such lesson']
        : policy.problems(entry, bodyOf(await readFile(join(dir, file), 'utf8')));
    if (problems.length > 0) {
      throw new Error(`practice.yaml, ${entry.lessonId}: ${problems.join('; ')}`);
    }
  }
  return new Map(entries.map((e) => [e.lessonId, e]));
}

/**
 * Small-group sessions from group.json. Session one is free, like the first chapter; the
 * guide's own words ship only for free sessions and only when the import was allowed to
 * include them, so nothing premium or over the excerpt cap reaches the static assets.
 */
async function groupFor(
  dir: string,
  chapters: readonly SiteChapter[],
  bookSlug: string,
): Promise<{ sessions: SiteSession[] } | undefined> {
  const path = join(dir, 'group.json');
  if (!existsSync(path)) return undefined;
  const raw: unknown = JSON.parse(await readFile(path, 'utf8'));
  if ((raw as { contract?: unknown }).contract !== 'arcadia.group-guide/v1') {
    throw new Error(`${path}: unknown contract`);
  }
  const guide = raw as GroupGuide;
  const byId = new Map(chapters.map((c) => [`${bookSlug}/${c.slug}`, c]));
  const sessions = guide.sessions.map((s): SiteSession => {
    const free = s.number === 1;
    const prepare = s.prepare.flatMap((id) => {
      const chapter = byId.get(id);
      const first = chapter?.lessons[0];
      if (!chapter || !first) throw new Error(`${path}: session ${String(s.number)} names ${id}`);
      return [{ title: chapter.title, href: `/courses/${bookSlug}/${chapter.slug}/${first.slug}` }];
    });
    return {
      number: s.number,
      slug: `session-${String(s.number)}`,
      title: s.title,
      free,
      prepare,
      questionCount: s.questionCount,
      agenda: s.agenda,
      ...(free && guide.textIncluded && s.text ? { text: s.text } : {}),
    };
  });
  return { sessions };
}

/**
 * Writes each reviewed assignment of the book's course.yaml to the private output and lists it
 * for the catalog (title, hours, week): nothing of its questions or answers enters the Worker.
 * `graded` says whether the book is a graded course, its coursework outline considered: a week
 * the outline asks for and course.yaml lacks leaves it ungraded.
 */
async function publishAssignments(
  slug: string,
): Promise<{ listed: SiteAssignment[]; course: Course | null; graded: boolean }> {
  const sources = join(repo, 'content/sources');
  const course = await new CourseLoader(sources).load(slug);
  if (!course) return { listed: [], course: null, graded: false };
  const outline = await new YamlOutlineStore(sources).load(slug);
  const weekOf = new Map(course.units.flatMap((u) => u.assignments.map((id) => [id, u.week])));
  const listed: SiteAssignment[] = [];
  // Only a graded course's assignments get files: a reviewed one of a half-approved book is
  // neither listed nor openable by id.
  for (const key of publishedAssignments(course, outline)) {
    const file = join(assignmentsOut, `${key.id}.json`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(key));
    const week = weekOf.get(key.id);
    listed.push({
      id: key.id,
      slug: last(key.id),
      title: key.title,
      hours: key.hours,
      ...(week === undefined ? {} : { week }),
    });
  }
  return { listed, course, graded: isGradedCourse(course, outline) };
}

async function buildBook(
  slug: string,
  loader: CatalogLoader,
  access: AccessPolicy,
): Promise<SiteBook> {
  const dir = join(generated, slug);
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) as Manifest;
  const config = await loader.book(slug);
  const practice = await practiceFor(slug, manifest, dir);
  const originals = await originalsFor(slug, manifest, config.original, loader);
  // A reviewed deck (arcadia slides, then review) replaces the slides built from the text.
  const decks = new Map(
    (await new YamlDeckStore(join(repo, 'content/sources')).load(slug))
      .filter((deck) => deck.reviewed)
      .map((deck) => [deck.lessonId, deck.slides.map(({ title, points }) => ({ title, points }))]),
  );
  const mediaFile = join(dir, 'media.json');
  const published = existsSync(mediaFile)
    ? (JSON.parse(await readFile(mediaFile, 'utf8')) as MediaIndexFile).items
    : [];
  media.push(...published);
  const listed = new Map(published.map((m) => [m.lessonId, m.seconds]));

  const chapters: SiteChapter[] = [];
  for (const chapter of manifest.chapters) {
    const free = access.isFree({
      chapterIndex: chapter.index,
      ...(manifest.access?.free === 'all' ? { freeOverride: true } : {}),
    });
    const lessons: SiteLesson[] = [];
    for (const lesson of chapter.lessons) {
      const base = {
        id: lesson.id,
        slug: last(lesson.id),
        index: lesson.index,
        title: lesson.title,
        minutes: lesson.minutes,
        free,
      };
      const body = bodyOf(await readFile(join(dir, lesson.file), 'utf8'));
      const p = practice.get(lesson.id);
      const shown = p !== undefined && (p.reviewed || showDrafts);
      const compiled = await compileLesson(body, { math: config.math === true });
      const lessonBody: LessonBody = {
        html: free
          ? await publishFigures(compiled.html, slug, dir)
          : await inlineFigures(compiled.html, dir),
        slides: decks.get(lesson.id) ?? slidesFor(lesson.title, body, config.math === true),
        ...(compiled.runners.length ? { runners: compiled.runners } : {}),
        ...(shown
          ? {
              practice: {
                summary: p.summary,
                // Prompts and choices only: answers and explanations are in the key.
                checks: p.checks.map(({ prompt, choices }) => ({ prompt, choices })),
                draft: !p.reviewed,
              },
            }
          : {}),
      };
      const bodyFile = join(free ? bodiesOut : premiumOut, `${lesson.id}.json`);
      await mkdir(dirname(bodyFile), { recursive: true });
      await writeFile(bodyFile, JSON.stringify(lessonBody));
      if (shown) {
        const keyFile = join(keysOut, `${lesson.id}.json`);
        await mkdir(dirname(keyFile), { recursive: true });
        await writeFile(keyFile, JSON.stringify(practiceKeyOf(p)));
        const bank = cardBanks.get(slug) ?? {};
        bank[lesson.id] = cardsOf(lesson.id, p);
        cardBanks.set(slug, bank);
      }
      // Only reviewed practice is ever asked or graded as coursework (drafts never are).
      if (p?.reviewed) {
        const challenge = challengeBanks.get(slug) ?? {};
        challenge[lesson.id] = p.checks.map(({ prompt, choices, answer, explain }, i) => ({
          id: checkIdOf(lesson.id, i),
          lessonId: lesson.id,
          prompt,
          choices,
          answer,
          explain,
        }));
        challengeBanks.set(slug, challenge);
        examBanks.set(slug, [
          ...(examBanks.get(slug) ?? []),
          ...p.exam.map(({ prompt, choices, answer, explain }, i) => ({
            id: `${lesson.id}#e${String(i)}`,
            lessonId: lesson.id,
            prompt,
            choices,
            answer,
            explain,
          })),
        ]);
      }
      const original = originals.get(lesson.id);
      if (!free && p?.summary) lockedSummaries.push(searchText.description(p.summary).slice(0, 60));
      lessons.push({
        ...base,
        // A free lesson's description (SEO): its reviewed summary. A locked lesson's summary is
        // premium and stays in the private bucket with its body.
        ...(free && p?.reviewed ? { summary: searchText.description(p.summary) } : {}),
        ...(original === undefined ? {} : { original }),
        // A lesson has a Listen tab once `arcadia audio` lists its clip in media.json; the
        // route checks access and sends the player to the file in R2.
        ...(listed.has(lesson.id)
          ? { audio: { src: `/api/media/${lesson.id}`, seconds: listed.get(lesson.id) as number } }
          : {}),
      });
    }
    chapters.push({
      slug: last(chapter.id),
      index: chapter.index,
      title: chapter.title,
      free,
      lessons,
    });
  }
  const all = chapters.flatMap((c) => c.lessons);
  const group = await groupFor(dir, chapters, manifest.bookSlug);
  const coursework = await publishAssignments(slug);
  // Spec ruling 1: a book is a graded course only when its course.yaml defines assignments, every
  // unit sets one, every one is reviewed and none its outline asks for is missing; until then it
  // has no course facts and lists none.
  const { graded } = coursework;
  const course = graded ? coursework.course : null;
  const assignments = graded ? coursework.listed : [];
  // A course's facts for the grade and the certificate: its lessons, its reviewed checks and exam
  // items, and the hours it asks (domain CourseHours, the same sum `arcadia check` uses).
  const reviewed = [...practice.values()].filter((p) => p.reviewed);
  const checks = reviewed.reduce((n, p) => n + p.checks.length, 0);
  const facts = course
    ? {
        course: {
          hours: new CourseHours().of({
            readingMinutes: all.reduce((n, l) => n + l.minutes, 0),
            checks,
            cards: reviewed.reduce((n, p) => n + p.cards.length, 0),
            assignmentHours: assignments.reduce((n, a) => n + a.hours, 0),
          }),
          ...(course.credits === undefined ? {} : { credits: course.credits }),
          checks,
          examItems: reviewed.reduce((n, p) => n + p.exam.length, 0),
          lessonIds: all.map((l) => l.id),
        },
      }
    : {};
  // The syllabus page's weeks (app/courses/[book]/syllabus): each unit's title, how much it reads,
  // and its published quizzes.
  const minutesOf = new Map(all.map((l) => [l.id, l.minutes]));
  const quizIds = new Set(assignments.map((a) => a.id));
  const syllabus = course
    ? {
        syllabus: {
          units: [...course.units]
            .sort((a, b) => a.week - b.week)
            .map((u) => ({
              week: u.week,
              title: u.title,
              lessons: u.lessons.length,
              minutes: u.lessons.reduce((n, id) => n + (minutesOf.get(id) ?? 0), 0),
              quizzes: u.assignments.filter((id) => quizIds.has(id)),
            })),
        },
      }
    : {};
  return {
    slug: manifest.bookSlug,
    title: manifest.title,
    generatedOn: manifest.generatedOn,
    ...(config.details === undefined ? {} : { details: config.details }),
    category: categoryFor(manifest.bookSlug, config.category),
    listed: config.listed !== false,
    assignments,
    textRights: manifest.rights.text,
    allFree: manifest.access?.free === 'all',
    lessonCount: all.length,
    minutes: all.reduce((n, l) => n + l.minutes, 0),
    chapters,
    ...(group ? { group } : {}),
    ...facts,
    ...syllabus,
  };
}

const slugs = (await readdir(generated))
  .filter((b) => existsSync(join(generated, b, 'manifest.json')))
  .sort();
const loader = new CatalogLoader(join(repo, 'content/sources'));
const books: SiteBook[] = [];
for (const slug of slugs) books.push(await buildBook(slug, loader, new AccessPolicy()));
const catalog: SiteCatalog = { contract: 'arcadia.site-catalog/v1', books };
await mkdir(dirname(out), { recursive: true });
await writeFile(out, `${JSON.stringify(catalog)}\n`);
await writeFile(mediaOut, `${JSON.stringify(media)}\n`);
const feeds = books.flatMap((b) => {
  const template = feedTemplate(b, media);
  if (!template) return [];
  const lessons = media.filter((m) => m.lessonId.startsWith(`${b.slug}/`)).map((m) => m.lessonId);
  // The feed's ETag: a refresh of an unchanged course answers 304 (after the access checks).
  const etag = createHash('sha256').update(template).digest('hex').slice(0, 16);
  return [{ slug: b.slug, title: b.title, etag, template, lessons }];
});
await writeFile(
  podcastOut,
  `${JSON.stringify({ contract: 'arcadia.podcast/v1', books: feeds })}\n`,
);
// A cover is drawn only when it is missing or its course was renamed: sharp is the slow part.
await mkdir(coversOut, { recursive: true });
const drawn: Record<string, string> = existsSync(coverTitles)
  ? (JSON.parse(await readFile(coverTitles, 'utf8')) as Record<string, string>)
  : {};
for (const { slug, title } of feeds) {
  const cover = join(coversOut, `${slug}.jpg`);
  if (drawn[slug] === title && existsSync(cover)) continue;
  // JPEG keeps a 3000 px cover under the 512 KB podcast apps ask for.
  await sharp(Buffer.from(coverSvg(title)))
    .jpeg({ quality: 88 })
    .toFile(cover);
  drawn[slug] = title;
}
await writeFile(coverTitles, `${JSON.stringify(drawn)}\n`);
await writeFile(join(publicOut, 'robots.txt'), searchText.robots(SITE_ORIGIN));
await writeFile(
  join(publicOut, 'sitemap.xml'),
  searchText.sitemap(SITE_ORIGIN, sitemapEntries(catalog)),
);
await writeFile(join(publicOut, 'llms.txt'), searchText.llms(SITE_ORIGIN, llmsDoc(catalog)));
const mustHide = books.flatMap((b) => {
  const course = `/courses/${b.slug}`;
  const lessons = b.chapters.flatMap((c) =>
    c.lessons.filter((l) => !l.free || !b.listed).map((l) => `${course}/${c.slug}/${l.slug}`),
  );
  const sessions = (b.group?.sessions ?? [])
    .filter((s) => !s.free || !b.listed)
    .map((s) => `${course}/group/${s.slug}`);
  const unlisted = b.listed ? [] : [course, ...(b.group ? [`${course}/group`] : [])];
  return [...unlisted, ...lessons, ...sessions];
});
await writeFile(
  guardOut,
  `${JSON.stringify({ noindex: [...APP_SCREENS, ...mustHide], secrets: lockedSummaries })}\n`,
);
// IndexNow's proof of ownership (scripts/indexnow.ts): the key, served as /<key>.txt. Only the
// production deploy sets INDEXNOW_KEY; a key IndexNow would refuse is skipped with a warning.
const indexNowKey = keyFileToWrite(process.env.INDEXNOW_KEY);
if (indexNowKey.warning) console.warn(indexNowKey.warning);
if (indexNowKey.file) {
  await writeFile(join(publicOut, indexNowKey.file), process.env.INDEXNOW_KEY ?? '');
}
// A card is drawn only when its words change, as the covers are.
await mkdir(ogOut, { recursive: true });
const ogDrawn: Record<string, string> = existsSync(ogTexts)
  ? (JSON.parse(await readFile(ogTexts, 'utf8')) as Record<string, string>)
  : {};
const cards = [
  { slug: 'site', title: SITE.name, subtitle: SITE.tagline },
  ...books
    .filter((b) => b.listed)
    .map((b) => ({
      slug: b.slug,
      title: b.title,
      subtitle: `${String(b.lessonCount)} lessons · ${b.allFree ? 'every lesson free' : 'the first chapter free'}`,
    })),
];
for (const { slug, title, subtitle } of cards) {
  const file = join(ogOut, `${slug}.jpg`);
  const text = `${title}\n${subtitle}`;
  if (ogDrawn[slug] === text && existsSync(file)) continue;
  await sharp(Buffer.from(ogCardSvg(title, subtitle)))
    .jpeg({ quality: 85 })
    .toFile(file);
  ogDrawn[slug] = text;
}
await writeFile(ogTexts, `${JSON.stringify(ogDrawn)}\n`);
await mkdir(cardsOut, { recursive: true });
for (const [slug, bank] of cardBanks) {
  await writeFile(join(cardsOut, `${slug}.json`), JSON.stringify(bank));
}
await mkdir(challengeOut, { recursive: true });
for (const [slug, bank] of challengeBanks) {
  await writeFile(join(challengeOut, `${slug}.json`), JSON.stringify(bank));
}
await mkdir(examOut, { recursive: true });
for (const [slug, bank] of examBanks) {
  await writeFile(join(examOut, `${slug}.json`), JSON.stringify(bank));
}
const all = books.flatMap((b) => b.chapters.flatMap((c) => c.lessons));
const free = all.filter((l) => l.free).length;
console.log(
  `content: ${String(books.length)} book(s), ${String(free)} free and ${String(all.length - free)} premium lesson(s) compiled → apps/web/.content`,
);
