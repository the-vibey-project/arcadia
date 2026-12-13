// The Lighthouse check (scripts/lighthouse.ts): every page it measures must score at least these
// floors, out of 100, on mobile and on desktop. Like the coverage floors, raise them as the site
// improves; lowering one is a decision to write down.

export const LIGHTHOUSE_CATEGORIES = [
  'performance',
  'accessibility',
  'best-practices',
  'seo',
] as const;
export type LighthouseCategory = (typeof LIGHTHOUSE_CATEGORIES)[number];

export const LIGHTHOUSE_FLOORS: Readonly<Record<LighthouseCategory, number>> = {
  // Every page measured 100 in all four on 2026-12-13. Performance keeps room for a shared CI
  // machine's noise; the rest hold at 100.
  performance: 90,
  accessibility: 100,
  'best-practices': 100,
  seo: 100,
};

export interface PageScores {
  readonly path: string;
  readonly formFactor: 'mobile' | 'desktop';
  /** Lighthouse's own scores, 0 to 1; null when it could not score the category. */
  readonly scores: Readonly<Partial<Record<LighthouseCategory, number | null>>>;
}

export interface LighthouseReport {
  readonly passed: boolean;
  readonly lines: readonly string[];
  readonly failures: readonly string[];
}

export function lighthouseReport(
  pages: readonly PageScores[],
  floors: Readonly<Record<LighthouseCategory, number>> = LIGHTHOUSE_FLOORS,
): LighthouseReport {
  const failures: string[] = [];
  const lines = pages.map((page) => {
    const where = `${page.formFactor} ${page.path}`;
    const cells = LIGHTHOUSE_CATEGORIES.map((category) => {
      const raw = page.scores[category];
      if (raw === null || raw === undefined) {
        failures.push(`${where}: ${category} was not scored`);
        return `${category} -`;
      }
      const score = Math.round(raw * 100);
      if (score < floors[category]) {
        failures.push(
          `${where}: ${category} ${String(score)} is below ${String(floors[category])}`,
        );
      }
      return `${category} ${String(score)}`;
    });
    return `${page.formFactor.padEnd(7)} ${page.path}  ${cells.join('  ')}`;
  });
  return { passed: failures.length === 0, lines, failures };
}
