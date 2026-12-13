// What every page tells search engines, AI answer engines and shared links: its title,
// description, canonical URL, robots rule and social card, and the structured data (JSON-LD) of
// course, lesson and home pages (docs/superpowers/specs/2026-12-12-seo-leo-design.md). Pure, so
// every tag is prerendered. Canonicals name production in every build: preview is kept out of
// search by its noindex header, not by its URLs.
import type { Metadata } from 'next';
import { SearchText } from '@arcadia/domain';
import type { SiteBook, SiteChapter, SiteLesson, SiteSession } from './catalog-types';
import { SELLER } from './legal';
import { minorDigits } from './money';
import { OFFERS, planName } from './plans';
import { SITE, SITE_NAME, SITE_ORIGIN } from './site';
import { STATIC_PAGES } from './static-pages';

export { SITE_ORIGIN };

/** App screens, private pages, locked lessons and the demo: prerendered, never listed. */
export const NOINDEX = { robots: { index: false, follow: true } } satisfies Metadata;

/** Structured data's currency: the site's, as ISO 4217 writes it. */
const CURRENCY = SITE.billing.currency.toUpperCase();
/** The paid offer courses list: the first subscription on sale (monthly before yearly), if any. */
const SUBSCRIPTION = OFFERS.filter((offer) => offer.mode === 'subscription').slice(0, 1);
const MINOR_UNIT = 10 ** minorDigits(SITE.billing);

const courseUrl = (book: SiteBook) => `${SITE_ORIGIN}/courses/${book.slug}`;
const lessonUrl = (book: SiteBook, chapter: SiteChapter, lesson: SiteLesson) =>
  `${courseUrl(book)}/${chapter.slug}/${lesson.slug}`;

/** Title, description, canonical, card and robots, the open graph and twitter tags in step. */
function page(
  title: string,
  description: string,
  url: string,
  image: string,
  hidden: boolean,
): Metadata {
  const images = [{ url: image, width: 1200, height: 630 }];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: SITE_NAME, type: 'website', images },
    twitter: { card: 'summary_large_image', title, description, images },
    ...(hidden ? NOINDEX : {}),
  };
}

const SITE_CARD = '/og/site.jpg';
/** The build draws a card for each listed course (scripts/og-card.ts); the rest use the site's. */
const courseCard = (book: SiteBook) => (book.listed ? `/og/${book.slug}.jpg` : SITE_CARD);

export function staticMeta(path: string): Metadata {
  const found = STATIC_PAGES.find((p) => p.path === path);
  if (!found) throw new RangeError(`${path} has no description in lib/static-pages.ts`);
  const meta = page(found.title, found.description, `${SITE_ORIGIN}${path}`, SITE_CARD, false);
  return path === '/' ? { ...meta, title: { absolute: SITE_NAME } } : meta;
}

export function courseDescription(book: SiteBook): string {
  if (book.details?.blurb) return book.details.blurb;
  const free = book.allFree ? 'every lesson is free' : 'the first chapter is free';
  return `A ${String(book.lessonCount)}-lesson course from ${book.title}: ${free}.`;
}

export function courseMeta(book: SiteBook): Metadata {
  return page(book.title, courseDescription(book), courseUrl(book), courseCard(book), !book.listed);
}

const text = new SearchText();

export function lessonMeta(book: SiteBook, chapter: SiteChapter, lesson: SiteLesson): Metadata {
  const title = `${lesson.title} · ${book.title}`;
  // A locked lesson's summary is premium: its description comes from the outline alone.
  const description =
    lesson.free && lesson.summary
      ? lesson.summary
      : // Chapter titles can carry Markdown (an ADR's `*loop`): the description is plain text.
        text.description(
          `Lesson ${String(lesson.index + 1)} of ${chapter.title}, in ${book.title}. Part of Pro.`,
        );
  // Only a free copied lesson credits its original (spec decision 5): a locked one is noindex,
  // and noindex beside a canonical to another site sends search engines two signals.
  const url = lesson.free && lesson.original ? lesson.original : lessonUrl(book, chapter, lesson);
  return page(title, description, url, courseCard(book), !lesson.free || !book.listed);
}

/** `1 week`, `3 weeks`: the count and the word in step. */
const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export function syllabusMeta(book: SiteBook): Metadata {
  const weeks = book.syllabus?.units.length ?? 0;
  const hours = Math.round(book.course?.hours ?? book.minutes / 60);
  const description = `${book.title}, week by week: ${count(weeks, 'week', 'weeks')}, ${count(book.assignments.length, 'quiz', 'quizzes')}, a final assessment and a certificate, about ${String(hours)} hours in all.`;
  return page(
    `Syllabus · ${book.title}`,
    description,
    `${courseUrl(book)}/syllabus`,
    courseCard(book),
    !book.listed,
  );
}

export function groupMeta(book: SiteBook, session?: SiteSession): Metadata {
  if (!session) {
    const description = `Study ${book.title} as a group, one session a week, with questions and an agenda for each.`;
    return page(
      `Study ${book.title} as a group`,
      description,
      `${courseUrl(book)}/group`,
      courseCard(book),
      !book.listed,
    );
  }
  return page(
    `Session ${String(session.number)}: ${session.title}`,
    `Session ${String(session.number)} of the group study of ${book.title}: ${session.title}.`,
    `${courseUrl(book)}/group/${session.slug}`,
    courseCard(book),
    !session.free || !book.listed,
  );
}

const CONTEXT = 'https://schema.org';
const organization = { '@type': 'Organization', name: SELLER, url: `${SITE_ORIGIN}/` };
/** The author of the courses: `owner` in arcadia.config.ts, with a home page if it names one. */
const person = {
  '@type': 'Person',
  name: SITE.owner.name,
  ...(SITE.owner.url ? { url: SITE.owner.url } : {}),
};

const crumbs = (items: readonly { name: string; item?: string }[]) => ({
  '@context': CONTEXT,
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, ...it })),
});

const HOME_CRUMB = { name: SITE_NAME, item: `${SITE_ORIGIN}/` };

export function courseJsonLd(book: SiteBook): object[] {
  if (!book.listed) return [];
  const hours = Math.ceil(book.course?.hours ?? book.minutes / 60);
  const d = book.details;
  const about =
    d && (d.isbn ?? d.amazonUrl ?? d.published)
      ? {
          about: {
            '@type': 'Book',
            name: book.title,
            author: person,
            ...(d.isbn ? { isbn: d.isbn } : {}),
            ...(d.amazonUrl ? { sameAs: d.amazonUrl } : {}),
            ...(d.published ? { datePublished: d.published } : {}),
          },
        }
      : {};
  const course = {
    '@context': CONTEXT,
    '@type': 'Course',
    name: book.title,
    description: courseDescription(book),
    url: courseUrl(book),
    provider: organization,
    author: person,
    isAccessibleForFree: book.allFree,
    hasCourseInstance: {
      '@type': 'CourseInstance',
      courseMode: 'online',
      courseWorkload: `PT${String(hours)}H`,
    },
    offers: [
      {
        '@type': 'Offer',
        price: 0,
        priceCurrency: CURRENCY,
        category: 'Free',
        description: book.allFree ? 'Every lesson' : 'The first chapter',
      },
      ...SUBSCRIPTION.map((offer) => ({
        '@type': 'Offer',
        price: offer.cents / MINOR_UNIT,
        priceCurrency: CURRENCY,
        category: 'Subscription',
        description: `${planName(offer.plan)}, every lesson and course`,
      })),
    ],
    ...about,
  };
  return [course, crumbs([HOME_CRUMB, { name: book.title }])];
}

export function lessonJsonLd(book: SiteBook, chapter: SiteChapter, lesson: SiteLesson): object[] {
  if (!lesson.free || !book.listed) return [];
  // A chapter has no page of its own: its crumb opens its first lesson.
  const first = chapter.lessons[0] ?? lesson;
  return [
    crumbs([
      HOME_CRUMB,
      { name: book.title, item: courseUrl(book) },
      { name: chapter.title, item: lessonUrl(book, chapter, first) },
      { name: lesson.title },
    ]),
  ];
}

export function siteJsonLd(): object[] {
  return [
    { '@context': CONTEXT, ...organization },
    { '@context': CONTEXT, ...person },
    { '@context': CONTEXT, '@type': 'WebSite', name: SITE_NAME, url: `${SITE_ORIGIN}/` },
  ];
}
