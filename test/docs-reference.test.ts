// The reference pages stay true by test, not by memory (docs/plan.md, "Documentation"): each test
// collects what the code actually has (variables it reads, routes, tables) and fails, naming
// what is missing, when the page does not mention it.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

/** Every file under `dir` (relative to the repo) whose name passes `keep`. */
function files(dir: string, keep: (name: string) => boolean): string[] {
  return readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && keep(e.name))
    .map((e) => relative(root, join(e.parentPath, e.name)));
}

/** A match's first group (always present in these patterns). */
const group = (m: RegExpMatchArray): string => m[1] ?? '';

/** The names a page mentions in backticks. */
const mentioned = (page: string) => new Set([...read(page).matchAll(/`([^`\n]+)`/g)].map(group));

const missingFrom = (page: string, names: Iterable<string>) => {
  const said = mentioned(page);
  return [...new Set(names)].filter((n) => !said.has(n)).sort();
};

describe('docs/reference/environment.md', () => {
  const code = [
    ...['apps/web/lib', 'apps/web/app', 'apps/web/worker', 'apps/web/scripts'].flatMap((d) =>
      files(d, (n) => /\.tsx?$/.test(n) && !n.endsWith('.d.ts')),
    ),
    'apps/web/vite.config.ts',
    ...files('apps/importer/src', (n) => n.endsWith('.ts')),
    ...files('packages', (n) => n.endsWith('.ts') && !n.endsWith('.d.ts')).filter(
      (f) => f.includes('/src/') && !f.includes('node_modules'),
    ),
  ];

  it('lists every variable, secret and flag the code reads', () => {
    const names: string[] = [];
    for (const file of code) {
      const text = read(file);
      // `env.STRIPE_TAX`, `e.GOOGLE_CLIENT_ID`, `process.env.INDEXNOW_KEY`
      for (const m of text.matchAll(/[\w$]\??\.([A-Z][A-Z0-9]*_[A-Z0-9_]+)\b/g))
        names.push(group(m));
      // An environment shape: `readonly CF_ACCOUNT_ID?: string`
      for (const m of text.matchAll(/readonly ([A-Z][A-Z0-9]*_[A-Z0-9_]+)\??:/g))
        names.push(group(m));
    }
    expect(names.length).toBeGreaterThan(30);
    expect(missingFrom('docs/reference/environment.md', names)).toEqual([]);
  });

  it('lists every var and binding in wrangler.jsonc, and every secret and variable CI uses', () => {
    const wrangler = read('apps/web/wrangler.jsonc');
    const names = [
      ...[...wrangler.matchAll(/"([A-Z][A-Z0-9_]+)"\s*:/g)].map(group),
      ...[...wrangler.matchAll(/"binding":\s*"([A-Z_]+)"/g)].map(group),
      ...files('.github/workflows', (n) => n.endsWith('.yml')).flatMap((f) =>
        [...read(f).matchAll(/(?:secrets|vars)\.([A-Z][A-Z0-9_]+)/g)].map(group),
      ),
    ];
    expect(missingFrom('docs/reference/environment.md', names)).toEqual([]);
  });
});

describe('docs/reference/routes.md', () => {
  it('lists every API route, and the one page rendered per request', () => {
    const routes = files('apps/web/app/api', (n) => n === 'route.ts').map((f) =>
      `/${relative('apps/web/app', f)}`
        .replace(/\/route\.ts$/, '')
        .replace(/\[(?:\.\.\.)?(\w+)\]/g, '<$1>'),
    );
    expect(routes.length).toBeGreaterThan(20);
    expect(missingFrom('docs/reference/routes.md', [...routes, '/verify/<id>'])).toEqual([]);
  });
});

describe('docs/reference/database.md', () => {
  const migrations = files('migrations', (n) => n.endsWith('.sql')).map(
    (f) => f.split('/').pop() ?? f,
  );

  it('lists every migration and every table they create', () => {
    const tables = migrations.flatMap((m) =>
      [...read(`migrations/${m}`).matchAll(/create table (?:if not exists )?"?(\w+)/gi)].map(group),
    );
    expect(tables.length).toBeGreaterThanOrEqual(20);
    expect(missingFrom('docs/reference/database.md', [...migrations, ...tables])).toEqual([]);
  });
});

describe('links in the docs', () => {
  const pages = [
    'README.md',
    'AGENTS.md',
    'apps/web/README.md',
    ...['docs/reference', 'docs/runbooks', 'docs/adr'].flatMap((d) =>
      files(d, (n) => n.endsWith('.md')),
    ),
  ];

  it('every relative link opens a file or folder that exists', () => {
    const broken = pages.flatMap((page) =>
      [...read(page).matchAll(/\]\(([^)\s]+)\)/g)]
        .map(group)
        .filter((href) => !/^[a-z]+:/.test(href) && !href.startsWith('#'))
        .map((href) => join(page, '..', href.split('#')[0] ?? ''))
        .filter((target) => {
          try {
            readdirSync(join(root, target));
            return false;
          } catch {
            try {
              read(target);
              return false;
            } catch {
              return true;
            }
          }
        })
        .map((target) => `${page} -> ${target}`),
    );
    expect(broken).toEqual([]);
  });
});
