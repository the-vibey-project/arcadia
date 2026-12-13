// The pages outside the courses, with the description search engines and shared links show
// (SEO spec). The page metadata (lib/seo.ts) and the build's sitemap and llms.txt
// (scripts/search-files.ts) both read it, so the two never disagree.
import { SITE_NAME } from './site';

export const STATIC_PAGES: readonly {
  readonly path: string;
  readonly title: string;
  readonly description: string;
}[] = [
  {
    path: '/',
    title: SITE_NAME,
    description:
      "Short, practical courses built from an author's books and code. The first chapter of every course is free.",
  },
  {
    path: '/pricing',
    title: 'Pricing',
    description:
      "Pro unlocks every lesson, the audio, the daily review, quizzes and certificates. Start with any course's free first chapter.",
  },
  {
    path: '/terms',
    title: 'Terms',
    description: 'The terms for using Arcadia and its Pro plan.',
  },
  {
    path: '/privacy',
    title: 'Privacy',
    description: 'What Arcadia keeps about you, why, and who helps run the site.',
  },
  { path: '/refunds', title: 'Refunds', description: 'When and how a Pro payment is refunded.' },
  {
    path: '/help',
    title: 'How it works',
    description:
      'How streaks, freezes, XP, the daily review, quizzes, grades and certificates work on Arcadia.',
  },
  {
    path: '/contact',
    title: 'Contact',
    description: 'Write to us about a course, your account or a privacy request.',
  },
];
