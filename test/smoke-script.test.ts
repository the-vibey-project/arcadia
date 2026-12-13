// scripts/smoke-test.sh runs after every deploy. A check split over two lines with `\` must keep
// its own command on the next line: another `retry` there swallows the check (M5 Plan 6 review).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const lines = readFileSync(new URL('../scripts/smoke-test.sh', import.meta.url), 'utf8').split(
  '\n',
);

describe('the smoke script', () => {
  it('never starts a new retry inside a continued line', () => {
    const broken = lines.flatMap((line, i) =>
      line.trimEnd().endsWith('\\') && /^\s*retry\b/.test(lines[i + 1] ?? '') ? [i + 1] : [],
    );
    expect(broken).toEqual([]);
  });

  it('checks the demo assignment page itself', () => {
    const at = lines.findIndex((l) => l.includes('the demo assignment page loads (200)'));
    expect(lines[at + 1]).toMatch(/^\s+status_is 200 GET \/courses\/learn-demo\/assignments\//);
  });

  it('checks the quiz route as a guest and from another site, and no grading route', () => {
    const text = lines.join('\n');
    expect(text).toContain('status_is 401 GET /api/assignments/learn-demo/');
    expect(text).toContain('post_is 403 https://example.com /api/assignments/learn-demo/');
    expect(text).not.toMatch(/\/api\/(grading|admin)\//);
  });

  it('checks the podcast feed as a guest, with a forged link and from another site', () => {
    const text = lines.join('\n');
    expect(text).toContain('status_is 401 GET /api/podcast\n');
    expect(text).toContain('status_is 404 GET /api/podcast/learn-demo/not-a-token.xml');
    expect(text).toContain('post_is 403 https://example.com /api/podcast/reset');
  });

  it('fails the production robots check when the site cannot be reached', () => {
    // The check runs the script's own functions, with a stand-in curl.
    const defs = lines.filter((l) => /^(robots_header|no_robots_header)\(\)/.test(l)).join('\n');
    const passes = (curl: string) => {
      try {
        execFileSync('bash', [
          '-c',
          `BASE=https://x.test\ncurl() { ${curl}; }\n${defs}\nno_robots_header`,
        ]);
        return true;
      } catch {
        return false;
      }
    };
    expect(passes('return 22')).toBe(false);
    expect(passes(String.raw`printf 'HTTP/2 200\r\ncontent-type: text/html\r\n'`)).toBe(true);
    expect(passes(String.raw`printf 'HTTP/2 200\r\nx-robots-tag: noindex\r\n'`)).toBe(false);
  });

  it('checks the search files, and that only production may be indexed', () => {
    const text = lines.join('\n');
    expect(text).toContain('status_is 200 GET /robots.txt');
    expect(text).toContain('status_is 200 GET /sitemap.xml');
    expect(text).toContain('status_is 200 GET /llms.txt');
    expect(text).toContain('"${BASE}" = "https://arcadia.example.com"');
    expect(text).toContain('production may be indexed');
    expect(text).toContain('preview tells search engines to stay away');
  });
});
