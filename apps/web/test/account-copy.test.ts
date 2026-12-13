// The progress panel's headings and its one line without Pro (M5 Plan 7 copy).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The panel and the helper that words its grades.
const panel = ['../components/progress-panel.tsx', '../lib/progress-view.ts']
  .map((file) => readFileSync(new URL(file, import.meta.url), 'utf8'))
  .join('\n');

describe('the progress panel', () => {
  it('uses the approved headings and the no-Pro line', () => {
    for (const text of [
      'Your progress',
      'Achievements',
      'Courses',
      'Grades are part of Pro.',
      'No grade yet',
      'Certificate',
    ]) {
      expect(panel).toContain(text);
    }
  });
});
