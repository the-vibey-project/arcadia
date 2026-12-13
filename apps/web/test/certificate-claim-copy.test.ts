// The claim form says a certificate is final before the learner claims it (M5 Plan 6 review, I6).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const form = readFileSync(
  new URL('../components/course-grade.tsx', import.meta.url),
  'utf8',
).replace(/\s+/g, ' ');

describe('the certificate claim form', () => {
  it('says the name and grade cannot be changed once claimed', () => {
    expect(form).toContain(
      'Your certificate keeps this name and today’s grade; neither can be changed once you claim it.',
    );
  });
});
