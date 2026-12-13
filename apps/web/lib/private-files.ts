// Where the build's private files are read from at request time (arcadia.config.ts,
// storage.privateFiles). `r2`: the private bucket, filled at deploy by
// scripts/publish-premium.ts. `worker`: the same files compiled into the Worker as lazy chunks
// (BundledObjects), so a site needs no R2 at all. The choice is a build-time constant
// (__PRIVATE_FILES__, vite.config.ts), so an R2 site's Worker never carries the bundled copies.
import { env } from 'cloudflare:workers';
import {
  assignmentKeyPath,
  cardBankKey,
  challengeBankKey,
  examBankKey,
  practiceKeyPath,
  premiumLessonKey,
} from '@arcadia/application';
import { BundledObjects, bucketLoaders } from '@arcadia/infrastructure/edge';

/** Each build folder under .content and how a file's id there becomes its bucket key. */
const FOLDERS = [
  { dir: '../.content/premium', keyOf: premiumLessonKey },
  { dir: '../.content/keys', keyOf: practiceKeyPath },
  { dir: '../.content/cards', keyOf: cardBankKey },
  { dir: '../.content/challenge', keyOf: challengeBankKey },
  { dir: '../.content/exam', keyOf: examBankKey },
  { dir: '../.content/assignments', keyOf: assignmentKeyPath },
] as const;

let bundled: BundledObjects | undefined;

function bundledFiles(): BundledObjects {
  bundled ??= new BundledObjects(
    bucketLoaders(
      __PRIVATE_FILES__ === 'worker'
        ? import.meta.glob<string>(
            '../.content/{premium,keys,cards,challenge,exam,assignments}/**/*.json',
            { query: '?raw', import: 'default' },
          )
        : {},
      FOLDERS,
    ),
  );
  return bundled;
}

/** The R2 bucket, when this site keeps its private files there and the binding exists. */
export function privateBucket(): R2Bucket | undefined {
  return __PRIVATE_FILES__ === 'r2' ? (env as { PREMIUM?: R2Bucket }).PREMIUM : undefined;
}

/** The private files, from R2 or from the Worker: every private-file adapter reads them here. */
export function privateFiles(): R2Bucket | BundledObjects {
  return privateBucket() ?? bundledFiles();
}
