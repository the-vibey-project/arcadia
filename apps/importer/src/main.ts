import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LearnCli } from './arcadia-cli';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
process.exitCode = await new LearnCli(repoRoot, process.env, console).main(process.argv.slice(2));
