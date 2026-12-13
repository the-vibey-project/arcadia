import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PrettierFormatter } from '../src/prettier-formatter';

describe('PrettierFormatter', () => {
  it("formats with the repository's own Prettier settings", async () => {
    const path = join(process.cwd(), 'content/sources/example/practice.yaml');
    const out = await new PrettierFormatter().format('summary:   "A \\"quoted\\" word."\n', path);
    expect(out).toBe(`summary: 'A "quoted" word.'\n`);
  });
});
