// Reads and checks `arcadia.config.ts`, the one file an operator edits to make the site theirs.
// The schema is strict, so a misspelt setting fails the build instead of being ignored, and a
// few rules a type cannot say (an https origin, unique categories, colours) are checked after
// the operator's settings are merged over the defaults.
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolveSiteConfig, type SiteConfig } from '@arcadia/domain';
import { z } from 'zod';
import type { SiteConfigLoaderInterface } from './interfaces/site-config-loader.interface';

const Text = z.string().trim().min(1);
const Hex = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'must be a #rgb or #rrggbb colour');
const Amount = z.number().int().nonnegative();
const Days = z.number().int().nonnegative();

const Category = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/, 'must be lower-case letters, digits, - or _'),
  label: Text,
  blurb: Text,
  accent: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  kind: z.strictObject({ label: Text, chapter: Text, chapters: Text, lesson: Text, lessons: Text }),
});

const Subscription = z
  .strictObject({ enabled: z.boolean(), amount: Amount, trialDays: Days })
  .partial();

const SiteConfigInputSchema = z
  .strictObject({
    name: Text,
    wordmark: z.tuple([z.string(), z.string()]),
    tagline: Text,
    description: Text,
    origin: z.url(),
    owner: z.strictObject({ name: Text, url: z.url().optional() }).partial(),
    legal: z
      .strictObject({
        seller: Text,
        governingLaw: Text,
        minimumAge: z.number().int().min(13),
        refundWindowDays: Days,
        updated: Text,
        reviewed: z.boolean(),
      })
      .partial(),
    community: z.strictObject({ name: Text, href: z.url() }),
    theme: z
      .strictObject({ accents: z.tuple([Hex, Hex, Hex]), accentsLight: z.tuple([Hex, Hex, Hex]) })
      .partial(),
    categories: z.array(Category).min(1),
    billing: z
      .strictObject({
        tierName: Text,
        currency: z.string().regex(/^[a-z]{3}$/, 'must be a lower-case ISO 4217 code'),
        locale: Text,
        taxCode: Text,
        lookupKeyPrefix: z
          .string()
          .regex(/^[a-z0-9_]+$/, 'must be lower-case letters, digits or _'),
        monthly: Subscription,
        annual: Subscription,
        lifetime: z
          .strictObject({
            enabled: z.boolean(),
            amount: Amount,
            seats: z.number().int().positive().nullable(),
            name: Text,
          })
          .partial(),
      })
      .partial(),
    storage: z.strictObject({ privateFiles: z.enum(['worker', 'r2']) }).partial(),
    email: z.strictObject({ dailyBudget: z.number().int().nonnegative() }).partial(),
    crawlers: z.strictObject({ blockTraining: z.boolean() }).partial(),
    rights: z
      .strictObject({
        excerptFraction: z.number().gt(0).lte(1),
        audioSampleSeconds: z.number().int().positive(),
      })
      .partial(),
    drafting: z.strictObject({ defaultModel: Text }).partial(),
    narration: z.strictObject({ voice: Text }).partial(),
    sources: z.strictObject({ deniedFolders: z.array(Text) }).partial(),
  })
  .partial();

export class SiteConfigError extends Error {
  override readonly name = 'SiteConfigError';
}

/** Checks an operator's settings and resolves them over the defaults. */
export function validateSiteConfig(input: unknown, source = 'arcadia.config.ts'): SiteConfig {
  const parsed = SiteConfigInputSchema.safeParse(input ?? {});
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    throw new SiteConfigError(`${source} is not valid:\n  ${problems.join('\n  ')}`);
  }
  const site = resolveSiteConfig(parsed.data);
  const problems: string[] = [];
  const origin = new URL(site.origin);
  if (origin.protocol !== 'https:') problems.push('origin: must start with https://');
  if (site.origin !== origin.origin) {
    problems.push(`origin: must be just the scheme and host, like ${origin.origin}`);
  }
  const ids = site.categories.map((c) => c.id);
  const repeated = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (repeated.length > 0) problems.push(`categories: "${repeated.join('", "')}" used twice`);
  if (problems.length > 0) {
    throw new SiteConfigError(`${source} is not valid:\n  ${problems.join('\n  ')}`);
  }
  return site;
}

export class SiteConfigLoader implements SiteConfigLoaderInterface {
  /** The file's default export, checked; the defaults alone when there is no file. */
  async load(file: string): Promise<SiteConfig> {
    if (!existsSync(file)) return validateSiteConfig({}, file);
    const module = (await import(pathToFileURL(file).href)) as { default?: unknown };
    return validateSiteConfig(module.default, file);
  }
}
