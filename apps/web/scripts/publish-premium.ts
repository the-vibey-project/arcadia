// Puts the premium lesson bodies that scripts/build-content.ts wrote to .content/premium into
// the private R2 bucket, where /api/lessons reads them for Pro members, and the practice answer
// keys from .content/keys beside them, where /api/practice/check grades answers, and each book's
// flashcard bank from .content/cards, where the daily review reads it. Runs in the
// deploy workflows before the Worker is deployed, so a new page never asks for a missing body.
//
// Only what changed is uploaded: the bucket keeps lessons/_published.json, each key's SHA-256
// as of the last run. Uses `wrangler r2 object`, under the account wrangler is logged in to
// (CLOUDFLARE_API_TOKEN in CI, which needs R2 edit permission): no storage keys in the repo.
//
//   npm run premium:publish -w @arcadia/web -- --local        the bucket `npm start` reads
//   npm run premium:publish -w @arcadia/web -- --preview      arcadia-premium-preview
//   npm run premium:publish -w @arcadia/web -- --production   arcadia-premium
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  assignmentKeyPath,
  cardBankKey,
  challengeBankKey,
  examBankKey,
  practiceKeyPath,
  premiumLessonKey,
} from '@arcadia/application';

const run = promisify(execFile);
const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Each folder of build output and where its files go in the bucket, by lesson ID.
const SOURCES = [
  { dir: join(web, '.content/premium'), keyOf: premiumLessonKey },
  { dir: join(web, '.content/keys'), keyOf: practiceKeyPath },
  // One card bank per book, by book slug.
  { dir: join(web, '.content/cards'), keyOf: cardBankKey },
  // One challenge bank (reviewed checks) and one exam bank per book, by book slug.
  { dir: join(web, '.content/challenge'), keyOf: challengeBankKey },
  { dir: join(web, '.content/exam'), keyOf: examBankKey },
  // Each reviewed assignment, public and private parts in one file, by assignment id.
  { dir: join(web, '.content/assignments'), keyOf: assignmentKeyPath },
] as const;
const INDEX = 'lessons/_published.json';

// Local uploads go one at a time: parallel wrangler processes writing the same state folder
// collide. Remote uploads are independent requests to R2, six at a time.
const TARGETS = {
  '--local': {
    bucket: 'arcadia-premium',
    where: ['--local', '--persist-to', '.wrangler/state'],
    parallel: 1,
  },
  '--preview': { bucket: 'arcadia-premium-preview', where: ['--remote'], parallel: 6 },
  '--production': { bucket: 'arcadia-premium', where: ['--remote'], parallel: 6 },
} as const;

// A site that keeps its private files in the Worker (storage.privateFiles: worker, the
// default) has no bucket to fill: the build already bundled them.
const site = JSON.parse(await readFile(join(web, '.content/site.json'), 'utf8')) as {
  storage: { privateFiles: 'worker' | 'r2' };
};
if (site.storage.privateFiles !== 'r2') {
  console.log('premium:publish: private files are bundled into the Worker; nothing to upload');
  process.exit(0);
}

const flag = process.argv.find((a): a is keyof typeof TARGETS => a in TARGETS);
if (!flag) {
  console.error(`usage: publish-premium ${Object.keys(TARGETS).join(' | ')}`);
  process.exit(2);
}
const target = TARGETS[flag];

const wrangler = (args: string[]) =>
  run('npx', ['wrangler', 'r2', 'object', ...args, ...target.where], {
    cwd: web,
    maxBuffer: 16 * 1024 * 1024,
  });

/** The `.json` files under `dir`; none when the build wrote no such folder. */
async function files(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true }).catch(
    (error: unknown) => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    },
  );
  return entries
    .filter((e) => e.isFile() && e.name.endsWith('.json'))
    .map((e) => join(e.parentPath, e.name))
    .sort();
}

/** What the last run published, or nothing when the bucket has no index yet. */
async function published(scratch: string): Promise<Record<string, string>> {
  const file = join(scratch, 'published.json');
  try {
    await wrangler(['get', `${target.bucket}/${INDEX}`, '--file', file]);
    return JSON.parse(await readFile(file, 'utf8')) as Record<string, string>;
  } catch {
    return {};
  }
}

const put = (key: string, file: string) =>
  wrangler([
    'put',
    `${target.bucket}/${key}`,
    '--file',
    file,
    '--content-type',
    'application/json; charset=utf-8',
  ]);

const scratch = await mkdtemp(join(tmpdir(), 'arcadia-premium-'));
try {
  const before = await published(scratch);
  const now: Record<string, string> = {};
  const changed: { key: string; file: string }[] = [];
  for (const { dir, keyOf } of SOURCES) {
    for (const file of await files(dir)) {
      const lessonId = relative(dir, file)
        .split(sep)
        .join('/')
        .replace(/\.json$/, '');
      const key = keyOf(lessonId);
      const hash = createHash('sha256')
        .update(await readFile(file))
        .digest('hex');
      now[key] = hash;
      // Content hashes of build output, not secrets: no timing attack to guard against.
      // eslint-disable-next-line security/detect-possible-timing-attacks
      if (before[key] !== hash) changed.push({ key, file });
    }
  }
  for (let i = 0; i < changed.length; i += target.parallel) {
    await Promise.all(changed.slice(i, i + target.parallel).map(({ key, file }) => put(key, file)));
    console.log(
      `premium: ${String(Math.min(i + target.parallel, changed.length))}/${String(changed.length)} uploaded`,
    );
  }
  // Lessons that stopped being premium stay in the bucket: harmless, and only Pro can read them.
  // A key whose practice was withdrawn stays too: the page no longer shows those checks.
  const index = join(scratch, 'index.json');
  await writeFile(index, JSON.stringify(now));
  await put(INDEX, index);
  console.log(
    `premium: ${String(Object.keys(now).length)} file(s) in ${target.bucket}, ${String(changed.length)} uploaded`,
  );
} finally {
  await rm(scratch, { recursive: true, force: true });
}
