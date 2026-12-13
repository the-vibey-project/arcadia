// Reports every R2 bucket on the Cloudflare account and fails when together they pass the 8 GB
// budget (lib/r2-budget.ts). The free plan's 10 GB is per account, so buckets this site does not
// use count too. Runs in the deploy workflows before anything is uploaded, under the account
// wrangler is logged in to (CLOUDFLARE_API_TOKEN in CI).
//
//   npm run r2:budget -w @arcadia/web
//
// wrangler reads sizes from the analytics API, so the token needs Account Analytics read as well
// as R2. Without it every bucket reads empty: that is reported as a warning, not a pass.
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { budgetReport, parseSize, type BucketSize } from '../lib/r2-budget';

const run = promisify(execFile);
const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// A site that keeps its private files in the Worker (storage.privateFiles: worker) has no bucket
// to watch, and its deploy token may have no R2 permission at all. Needs `npm run content` first.
const site = JSON.parse(await readFile(resolve(web, '.content/site.json'), 'utf8')) as {
  storage: { privateFiles: 'worker' | 'r2' };
};
if (site.storage.privateFiles !== 'r2') {
  console.log('r2:budget: private files are bundled into the Worker; no bucket to check');
  process.exit(0);
}
const wrangler = async (...args: string[]) =>
  (await run('npx', ['wrangler', ...args], { cwd: web, maxBuffer: 8 * 1024 * 1024 })).stdout;

const names = [...(await wrangler('r2', 'bucket', 'list')).matchAll(/^name:\s+(\S+)$/gm)].map(
  (m) => m[1] ?? '',
);
const buckets: BucketSize[] = [];
for (const name of names) {
  try {
    const info = JSON.parse(await wrangler('r2', 'bucket', 'info', name, '--json')) as {
      bucket_size: string;
      object_count: string;
    };
    buckets.push({
      name,
      bytes: parseSize(info.bucket_size),
      objects: Number(info.object_count.replaceAll(',', '')),
    });
  } catch (error) {
    // A size we cannot read is never taken as zero in silence.
    console.log(`::warning::could not read the size of ${name}: ${(error as Error).message}`);
    buckets.push({ name, bytes: 0, objects: 0 });
  }
}

const report = budgetReport(buckets);
for (const line of report.lines) console.log(line);
if (report.verdict === 'unmeasured') {
  console.log(
    '::warning::every R2 bucket read empty: the token probably lacks Account Analytics read, so the budget was not checked',
  );
} else if (report.verdict === 'over') {
  console.log('::error::R2 storage is past the 8 GB budget (the free plan stops at 10 GB)');
  process.exitCode = 1;
}
