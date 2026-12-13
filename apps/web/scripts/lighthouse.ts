// Lighthouse on the built site, mobile and desktop, against the floors in lib/lighthouse-floors.ts.
// Serve the build first (`npm start`, or the browser tests' server), then:
//   npm run lighthouse -w @arcadia/web [-- --base http://localhost:8787]
// It measures the home page, pricing, help, and the first course's page, syllabus and lesson
// from the sitemap. Locally it finds the installed Chrome; CI points CHROME_PATH at Playwright's.
import { readFileSync } from 'node:fs';
import * as chromeLauncher from 'chrome-launcher';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';
import { LIGHTHOUSE_CATEGORIES, lighthouseReport, type PageScores } from '../lib/lighthouse-floors';

const baseArg = process.argv.indexOf('--base');
const base = baseArg > 0 ? (process.argv[baseArg + 1] ?? '') : 'http://localhost:8787';

function pagesToMeasure(): string[] {
  const xml = readFileSync(new URL('../public/sitemap.xml', import.meta.url), 'utf8');
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1] ?? '/').pathname);
  const depth = (p: string) => p.split('/').filter(Boolean).length;
  const course = paths.find((p) => p.startsWith('/courses/') && depth(p) === 2) ?? '';
  const pick = [
    '/',
    '/pricing',
    '/help',
    course,
    paths.find((p) => p === `${course}/syllabus`),
    paths.find((p) => p.startsWith(`${course}/`) && depth(p) === 4),
  ];
  return pick.filter((p): p is string => Boolean(p));
}

// GitHub's Ubuntu runners forbid Chromium's own sandbox (AppArmor blocks unprivileged user
// namespaces), so in CI it runs without it, as Playwright runs it there; the page is our own build.
const ciFlags = process.env.CI ? ['--no-sandbox', '--disable-dev-shm-usage'] : [];
const chrome = await chromeLauncher.launch({ chromeFlags: ['--headless=new', ...ciFlags] });
const pages: PageScores[] = [];
try {
  for (const formFactor of ['mobile', 'desktop'] as const) {
    for (const path of pagesToMeasure()) {
      const result = await lighthouse(
        `${base}${path}`,
        {
          port: chrome.port,
          logLevel: 'error',
          onlyCategories: [...LIGHTHOUSE_CATEGORIES],
          // Every host but production says noindex on purpose (lib/security-headers.ts);
          // scripts/smoke-test.sh checks production does not. So "can be indexed" is skipped here.
          skipAudits: ['is-crawlable'],
        },
        formFactor === 'desktop' ? desktopConfig : undefined,
      );
      const categories = result?.lhr.categories ?? {};
      pages.push({
        path,
        formFactor,
        scores: Object.fromEntries(
          LIGHTHOUSE_CATEGORIES.map((c) => [c, categories[c]?.score ?? null]),
        ),
      });
    }
  }
} finally {
  chrome.kill();
}

const report = lighthouseReport(pages);
for (const line of report.lines) console.log(line);
for (const failure of report.failures) console.log(`::error::Lighthouse ${failure}`);
process.exitCode = report.passed ? 0 : 1;
