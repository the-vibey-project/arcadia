// Your site's settings. Everything you leave out keeps its default
// (packages/domain/src/site/site-config.ts, where every setting is documented). The content
// build checks this file and fails on a misspelt or invalid setting, so `npm run content` (or
// `npm run setup`, which writes this file for you) tells you at once if something is off.
//
// Secrets never go here: API keys and the like are Cloudflare secrets (docs/runbooks/secrets.md).
import { defineSite } from '@arcadia/domain';

export default defineSite({
  name: 'Arcadia',
  wordmark: ['arc', 'adia'],
  tagline: 'Short, practical courses, free to start.',
  origin: 'https://arcadia.example.com',
  owner: { name: 'The Arcadia authors' },
  legal: {
    seller: 'Example Learning LLC',
    governingLaw: 'Delaware',
  },
  // community: { name: 'our forum', href: 'https://forum.example.com' },
  categories: [
    {
      id: 'general',
      label: 'Courses',
      blurb: 'Read a lesson in five minutes, practise what it taught, and come back tomorrow.',
      accent: 0,
      kind: {
        label: 'Course',
        chapter: 'Chapter',
        chapters: 'chapters',
        lesson: 'lesson',
        lessons: 'short lessons',
      },
    },
  ],
  billing: {
    tierName: 'Pro',
    currency: 'usd',
    monthly: { enabled: true, amount: 1200, trialDays: 7 },
    annual: { enabled: true, amount: 12000, trialDays: 7 },
    lifetime: { enabled: false, amount: 36000, seats: 100, name: 'Lifetime' },
  },
});
