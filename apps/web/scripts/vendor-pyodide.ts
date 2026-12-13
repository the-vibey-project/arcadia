// Copies Pyodide's core runtime from node_modules into public/pyodide, so Python lessons
// load it from this site: no third-party CDN sees learners, and Cloudflare serves static
// assets free. Only the core is copied (about 12 MB); packages beyond the standard library
// are not offered yet. Every file is under the 25 MiB static-asset limit.
import { copyFile, mkdir, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FILES = [
  'pyodide.mjs',
  'pyodide.asm.mjs',
  'pyodide.asm.wasm',
  'python_stdlib.zip',
  'pyodide-lock.json',
];
const ASSET_LIMIT = 25 * 1024 * 1024;

const here = dirname(fileURLToPath(import.meta.url));
const from = dirname(createRequire(import.meta.url).resolve('pyodide/package.json'));
const to = resolve(here, '../public/pyodide');

await mkdir(to, { recursive: true });
let bytes = 0;
for (const file of FILES) {
  const size = (await stat(join(from, file))).size;
  if (size > ASSET_LIMIT) throw new Error(`${file} is ${String(size)} bytes, over the asset limit`);
  await copyFile(join(from, file), join(to, file));
  bytes += size;
}
console.log(
  `pyodide: ${String(FILES.length)} files, ${(bytes / 1048576).toFixed(1)} MiB → public/pyodide`,
);
