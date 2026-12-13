#!/usr/bin/env node
// Privacy scan: refuses a tree or a history that mentions anything on a private deny-list.
//
// The deny-list is never committed, because the list itself is private (names, domains, private
// folder names). Point ARCADIA_DENYLIST at a file outside the repository with one extended
// regular expression per line (case-insensitive; blank lines and lines starting with # are
// skipped). Without it the scan says so and passes, so a fresh clone is not blocked.
//
//   ARCADIA_DENYLIST=~/.config/arcadia/privacy-denylist.txt node scripts/privacy-scan.mjs
//   ARCADIA_DENYLIST=… node scripts/privacy-scan.mjs --history   # also every commit's patch
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const listPath = process.env.ARCADIA_DENYLIST;
if (!listPath) {
  console.log('privacy-scan: ARCADIA_DENYLIST is not set, nothing to check.');
  process.exit(0);
}

const patterns = readFileSync(listPath, 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('#'));
// eslint-disable-next-line security/detect-non-literal-regexp -- patterns come from the operator's own deny-list file.
const denied = patterns.map((pattern) => new RegExp(pattern, 'i'));

const git = (args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024 });

const hits = [];
const check = (where, text) => {
  text.split('\n').forEach((line, index) => {
    for (const pattern of denied) {
      if (pattern.test(line)) hits.push(`${where}:${index + 1}: matches /${pattern.source}/`);
    }
  });
};

// Every tracked file in the working tree, plus every file name.
for (const file of git(['ls-files']).split('\n').filter(Boolean)) {
  check(`name ${file}`, file);
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue; // deleted in the working tree but still tracked
  }
  check(file, text);
}

if (process.argv.includes('--history')) {
  const log = git(['log', '--all', '-p', '--format=commit %H%n%B']);
  check('history', log);
}

if (hits.length > 0) {
  // Never print the matching text itself: the report may be shared.
  console.error(`privacy-scan: ${hits.length} hit(s)\n  ${hits.slice(0, 200).join('\n  ')}`);
  process.exit(1);
}
console.log(`privacy-scan: clean (${denied.length} patterns).`);
