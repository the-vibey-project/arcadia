import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SiteConfigLoader } from '@arcadia/infrastructure';
import { LearnCli } from './arcadia-cli';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
// The site's settings, checked before any command runs: a bad config stops here, named.
const site = await new SiteConfigLoader().load(join(repoRoot, 'arcadia.config.ts'));
process.exitCode = await new LearnCli(repoRoot, process.env, console, { site }).main(
  process.argv.slice(2),
);
