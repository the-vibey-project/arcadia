// After `npm run content`: the files the build writes for search engines and AI answer engines
// (SEO spec). They exist, list no locked lesson, carry no premium text, and every listed course
// has its social card.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import type { SiteCatalog } from '../apps/web/lib/catalog-types';

const web = fileURLToPath(new URL('../apps/web', import.meta.url));
const repo = fileURLToPath(new URL('..', import.meta.url));
const read = (file: string) => readFileSync(join(web, 'public', file), 'utf8');
const catalog = JSON.parse(readFileSync(join(web, '.content/catalog.json'), 'utf8')) as SiteCatalog;

describe('the search files', () => {
  it('writes robots.txt, sitemap.xml and llms.txt into public/', () => {
    expect(read('robots.txt')).toContain('User-agent: GPTBot\nDisallow: /\n');
    expect(read('robots.txt')).toContain(
      'Sitemap: https://arcadia.example.com/sitemap.xml',
    );
    expect(read('sitemap.xml')).toContain(
      '<loc>https://arcadia.example.com/pricing</loc>',
    );
    expect(read('llms.txt').startsWith('# Arcadia\n')).toBe(true);
  });

  it('puts no locked lesson, essay or demo page in the sitemap or llms.txt', () => {
    const files = read('sitemap.xml') + read('llms.txt');
    for (const b of catalog.books) {
      for (const c of b.chapters) {
        for (const l of c.lessons) {
          const path = `/courses/${b.slug}/${c.slug}/${l.slug}`;
          if (!l.free || l.original !== undefined || !b.listed) {
            expect(files, path).not.toContain(`${path})`);
            expect(files, path).not.toContain(`${path}<`);
          }
        }
      }
    }
    expect(files).not.toContain('/courses/learn-demo');
  });

  it('puts no premium text in them', () => {
    const files = read('sitemap.xml') + read('llms.txt');
    const premium = join(web, '.content/premium');
    for (const name of readdirSync(premium, { recursive: true }) as string[]) {
      if (!name.endsWith('.json')) continue;
      const body = JSON.parse(readFileSync(join(premium, name), 'utf8')) as { html: string };
      const words = body.html
        .replace(/<[^>]+>/g, ' ')
        .split(/\s+/)
        .filter(Boolean);
      if (words.length < 40) continue;
      expect(files, name).not.toContain(words.slice(20, 32).join(' '));
    }
    const locked = new Set(
      catalog.books.flatMap((b) => b.chapters.flatMap((c) => c.lessons.filter((l) => !l.free))),
    );
    for (const b of catalog.books) {
      const file = join(repo, 'content/sources', b.slug, 'practice.yaml');
      if (!existsSync(file)) continue;
      const entries = (
        parse(readFileSync(file, 'utf8')) as {
          lessons?: Record<string, { summary?: string }>;
        }
      ).lessons;
      for (const l of locked) {
        const summary = entries?.[l.id]?.summary;
        if (summary) expect(files, l.id).not.toContain(summary.slice(0, 60));
      }
    }
  });

  it('draws a 1200×630 card per listed course and one for the site', async () => {
    for (const slug of ['site', ...catalog.books.filter((b) => b.listed).map((b) => b.slug)]) {
      const meta = await sharp(join(web, 'public/og', `${slug}.jpg`)).metadata();
      expect([slug, meta.width, meta.height, meta.format]).toEqual([slug, 1200, 630, 'jpeg']);
    }
  });
});
