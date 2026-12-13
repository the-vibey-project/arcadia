// Gate 7: the Workers free plan rejects a Worker over 3 MiB compressed. Fail the build at
// 2.8 MiB to keep headroom. Measures what Wrangler uploads: every file under dist/server
// that its module rules attach (JavaScript and Wasm, plus the .html, .txt, .sql and .bin
// files its default rules take as text and data modules), gzipped together, as Wrangler
// compresses the upload as one body. Run after `vite build`.
import { gzipSync } from 'node:zlib';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const LIMIT_BYTES = 2.8 * 1024 * 1024;
const root = process.argv[2] ?? 'apps/web/dist/server';

function modules(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return modules(path);
    return /\.(m?js|wasm|html|txt|sql|bin)$/.test(name) ? [path] : [];
  });
}

const files = modules(root);
if (files.length === 0) {
  console.error(`check-worker-size: no modules under ${root}; run the web build first.`);
  process.exit(1);
}
const raw = Buffer.concat(files.map((f) => readFileSync(f)));
const gzipped = gzipSync(raw, { level: 9 }).length;
const kib = (n) => `${(n / 1024).toFixed(1)} KiB`;
const share = ((gzipped / LIMIT_BYTES) * 100).toFixed(0);
console.log(
  `Worker: ${files.length} modules, ${kib(raw.length)} raw, ${kib(gzipped)} gzip (${share}% of the 2.8 MiB gate)`,
);
if (gzipped > LIMIT_BYTES) {
  console.error(
    'check-worker-size: over budget. Lazy-load client-only libraries or split them out.',
  );
  process.exit(1);
}
