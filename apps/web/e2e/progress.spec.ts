// A guest can finish a free lesson and still see it finished after a reload: progress lives in
// the browser until they sign in (components/progress.ts).
import { expect, test } from '@playwright/test';
import { SITEMAP_PATHS, isLesson } from './site';

test('a guest marks a free lesson complete and it stays complete', async ({ page }) => {
  const lesson = SITEMAP_PATHS.find(isLesson);
  expect(lesson, 'the sitemap lists a free lesson').toBeDefined();
  await page.goto(lesson ?? '/');

  await page.getByRole('button', { name: 'Mark lesson complete' }).click();
  await expect(page.getByRole('button', { name: 'Lesson complete ✓' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save my progress' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Lesson complete ✓' })).toBeDisabled();
});
