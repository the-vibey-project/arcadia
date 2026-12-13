// The Lighthouse check: every page scores at least the floor in each category, on mobile and on
// desktop. A category Lighthouse could not score fails rather than passing unseen.
import { describe, expect, it } from 'vitest';
import { LIGHTHOUSE_FLOORS, lighthouseReport, type PageScores } from '../lib/lighthouse-floors';

const page = (path: string, scores: PageScores['scores']): PageScores => ({
  path,
  formFactor: 'mobile',
  scores,
});
const perfect = { performance: 1, accessibility: 1, 'best-practices': 1, seo: 1 };

describe('lighthouseReport', () => {
  it('passes when every page meets every floor, and prints each score out of 100', () => {
    const report = lighthouseReport([page('/', perfect)]);
    expect(report.passed).toBe(true);
    expect(report.lines).toEqual([
      'mobile  /  performance 100  accessibility 100  best-practices 100  seo 100',
    ]);
  });

  it('fails and names the page, form factor and category below its floor', () => {
    const report = lighthouseReport([
      page('/', perfect),
      { path: '/pricing', formFactor: 'desktop', scores: { ...perfect, accessibility: 0.874 } },
    ]);
    expect(report.passed).toBe(false);
    expect(report.failures).toEqual([
      `desktop /pricing: accessibility 87 is below ${String(LIGHTHOUSE_FLOORS.accessibility)}`,
    ]);
  });

  it('fails a category Lighthouse could not score', () => {
    const report = lighthouseReport([page('/', { ...perfect, performance: null })]);
    expect(report.passed).toBe(false);
    expect(report.failures).toEqual(['mobile /: performance was not scored']);
    expect(report.lines[0]).toContain('performance -');
  });

  it('takes other floors when given them', () => {
    const scores = { performance: 0.5, accessibility: 0.5, 'best-practices': 0.5, seo: 0.5 };
    const floors = { performance: 50, accessibility: 50, 'best-practices': 50, seo: 50 };
    expect(lighthouseReport([page('/', scores)], floors).passed).toBe(true);
  });

  it('holds every floor between 0 and 100', () => {
    for (const floor of Object.values(LIGHTHOUSE_FLOORS)) {
      expect(floor).toBeGreaterThan(0);
      expect(floor).toBeLessThanOrEqual(100);
    }
  });
});
