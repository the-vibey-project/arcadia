// Everything that makes one Arcadia site differ from another: its name and address, who runs
// it, its legal facts, its look, its course categories, its prices and its policies. An
// operator writes only what differs from the defaults in `arcadia.config.ts` at the repository
// root; `resolveSiteConfig` fills in the rest. The domain only describes and resolves it (no
// I/O, no validation library): infrastructure validates the file, and the composition roots
// pass each value to the class that needs it as a constructor option.

import type { SiteConfig, SiteConfigInput } from './interfaces/site-config.interface';

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  name: 'Arcadia',
  wordmark: ['arc', 'adia'],
  tagline: 'Short, practical courses, free to start.',
  description:
    'Short, practical courses: read, listen, practise and get a certificate. The first chapter of every course is free.',
  origin: 'https://arcadia.example.com',
  owner: { name: 'The Arcadia authors' },
  legal: {
    seller: 'Example Learning LLC',
    governingLaw: 'Delaware',
    minimumAge: 13,
    refundWindowDays: 14,
    updated: '13 December 2026',
    reviewed: false,
  },
  theme: {
    accents: ['#f5b552', '#46d9c8', '#b3a1ff'],
    accentsLight: ['#8a5206', '#0b6e64', '#5b3fd0'],
  },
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
    locale: 'en-US',
    taxCode: 'txcd_20060358',
    lookupKeyPrefix: 'arcadia_pro',
    monthly: { enabled: true, amount: 1200, trialDays: 7 },
    annual: { enabled: true, amount: 12000, trialDays: 7 },
    lifetime: { enabled: false, amount: 36000, seats: 100, name: 'Lifetime' },
  },
  storage: { privateFiles: 'worker' },
  email: { dailyBudget: 300 },
  crawlers: { blockTraining: true },
  rights: { excerptFraction: 0.1, audioSampleSeconds: 300 },
  drafting: { defaultModel: 'claude-opus-5-5' },
  narration: { voice: 'am_michael' },
  sources: { deniedFolders: [] },
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function merge(base: unknown, over: unknown): unknown {
  if (over === undefined) return base;
  if (!isPlainObject(base) || !isPlainObject(over)) return over;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(over)) {
    out[key] = merge(base[key], value);
  }
  return out;
}

/** The operator's settings over the defaults: objects merge, lists and values replace. */
export function resolveSiteConfig(input: SiteConfigInput = {}): SiteConfig {
  return merge(DEFAULT_SITE_CONFIG, input) as SiteConfig;
}

/** Typed identity for `arcadia.config.ts`, so an editor checks and completes the settings. */
export const defineSite = (input: SiteConfigInput): SiteConfigInput => input;

/** How the day's email budget is split. At Brevo's free 300 a day: 150, 40 and 108. */
export interface EmailBudget {
  readonly signInLinksPerDay: number;
  readonly contactPerDay: number;
  readonly dailyEmailsPerDay: number;
}

export function emailBudget(dailyBudget: number): EmailBudget {
  const total = Math.max(0, Math.floor(dailyBudget));
  return {
    signInLinksPerDay: Math.floor(total / 2),
    contactPerDay: Math.floor((total * 2) / 15),
    dailyEmailsPerDay: Math.floor((total * 9) / 25),
  };
}

/** The Stripe lookup key of each paid plan. */
export const lookupKey = (prefix: string, plan: 'monthly' | 'annual' | 'lifetime'): string =>
  `${prefix}_${plan}`;
