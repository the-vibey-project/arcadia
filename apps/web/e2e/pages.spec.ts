// Every public page loads without a script error, has a title and one main heading, and passes
// axe's WCAG 2.1 A and AA rules. The page list is the sitemap, so new pages are covered too.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { SITEMAP_PATHS, UNLISTED_PAGES } from './site';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(
    violations.map(
      (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
    ),
  ).toEqual([]);
}

// Cloudflare Turnstile, which the contact form loads when its keys are set (`npm run setup` writes
// Cloudflare's test keys): its widget keeps polling, so a page holding it never goes network-idle.
// A stand-in that renders nothing keeps every run deterministic, offline or not.
const TURNSTILE_STUB = 'window.turnstile = { render: () => "stub", reset: () => {} };';

async function open(page: Page, path: string) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: TURNSTILE_STUB }),
  );
  const response = await page.goto(path, { waitUntil: 'networkidle' });
  return { status: response?.status(), errors };
}

test('the sitemap lists the site’s pages', () => {
  expect(SITEMAP_PATHS.length).toBeGreaterThan(10);
});

for (const path of SITEMAP_PATHS) {
  test(`${path} loads, is titled and passes axe`, async ({ page }) => {
    const { status, errors } = await open(page, path);
    expect(status).toBe(200);
    expect(errors).toEqual([]);
    await expect(page).toHaveTitle(/\S/);
    await expect(page.locator('h1')).toHaveCount(1);
    await expectAccessible(page);
  });
}

for (const path of UNLISTED_PAGES) {
  test(`${path} opens for a guest and passes axe`, async ({ page }) => {
    const { status, errors } = await open(page, path);
    expect(status).toBe(200);
    expect(errors).toEqual([]);
    await expectAccessible(page);
  });
}

test('a missing page answers 404 with the site’s own page, which passes axe', async ({ page }) => {
  const { status, errors } = await open(page, '/no-such-page');
  expect(status).toBe(404);
  expect(errors).toEqual([]);
  await expect(page.locator('h1')).toHaveCount(1);
  await expectAccessible(page);
});
