// `npm run setup`: a guided first setup for your own Arcadia site. It asks for the basics, writes
// them into arcadia.config.ts and wrangler.jsonc, can create the two D1 databases, and writes
// apps/web/.dev.vars with fresh secrets. Safe to run again: each answer defaults to what the
// files already say, and nothing it does not ask about is changed. It never prints a secret.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import {
  configValue,
  fillDevVars,
  hostOf,
  parseDatabaseId,
  patchConfig,
  patchWrangler,
} from './setup-steps';

const repo = join(import.meta.dirname, '..');
const configPath = join(repo, 'arcadia.config.ts');
const wranglerPath = join(repo, 'apps/web/wrangler.jsonc');
const devVarsPath = join(repo, 'apps/web/.dev.vars');
const devVarsExample = join(repo, 'apps/web/.dev.vars.example');

// One line iterator for every answer: readline's question() drops lines that arrive before it is
// asked, which loses answers piped in (printf '…' | npm run setup) all at once.
const rl = createInterface({ input: stdin, terminal: stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
const ask = async (question: string, fallback = '') => {
  stdout.write(fallback ? `${question} [${fallback}] ` : `${question} `);
  const next = await lines.next();
  const answer = next.done ? '' : next.value.trim();
  if (!stdin.isTTY) stdout.write(`${answer}\n`);
  return answer || fallback;
};
const yes = async (question: string) => /^y/i.test(await ask(`${question} (y/N)`));

console.log('\nArcadia setup. Press Enter to keep the value in brackets.\n');

const config = readFileSync(configPath, 'utf8');
const name = await ask("Your site's name:", configValue(config, 'name') ?? 'Arcadia');
let origin = await ask(
  'Its address (https://, no path):',
  configValue(config, 'origin') ?? 'https://courses.example.org',
);
for (let tries = 0; !hostOf(origin); tries += 1) {
  if (tries === 3)
    throw new Error('setup needs an https address, such as https://courses.example.org');
  origin = await ask('That is not an https address with no path. Try again:');
}
const host = hostOf(origin) ?? '';
const previewHost = await ask(
  'Preview address (a host, for the develop branch):',
  `preview.${host}`,
);
const ownerName = await ask(
  'Who writes the courses (shown as their author):',
  /owner: \{ name: '([^']*)'/.exec(config)?.[1] ?? name,
);
const seller = await ask(
  'The legal name that runs the site (for the terms and receipts):',
  configValue(config, 'seller') ?? ownerName,
);
const governingLaw = await ask(
  'Whose laws govern the terms (e.g. "England and Wales", "Delaware"):',
  configValue(config, 'governingLaw') ?? '',
);

const site = patchConfig(config, { name, origin, ownerName, seller, governingLaw });
writeFileSync(configPath, site.text);
console.log(`\n✔ arcadia.config.ts: name, wordmark, address, author and legal names written.`);

let databaseIds: { production?: string | undefined; preview?: string | undefined } = {};
if (
  await yes('\nCreate the D1 databases (arcadia, arcadia-preview) on your Cloudflare account now?')
) {
  const create = (db: string) => {
    try {
      const out = execFileSync('npx', ['wrangler', 'd1', 'create', db], {
        cwd: join(repo, 'apps/web'),
        encoding: 'utf8',
        stdio: ['inherit', 'pipe', 'inherit'],
      });
      const id = parseDatabaseId(out);
      console.log(
        id ? `✔ ${db} created.` : `! ${db}: could not read its id; paste it into wrangler.jsonc.`,
      );
      return id;
    } catch {
      console.log(`! ${db} was not created (signed in? \`npx wrangler login\`). Skipping.`);
      return undefined;
    }
  };
  databaseIds = { production: create('arcadia'), preview: create('arcadia-preview') };
}
const wrangler = patchWrangler(
  readFileSync(wranglerPath, 'utf8'),
  { production: host, preview: previewHost },
  databaseIds,
);
writeFileSync(wranglerPath, wrangler.text);
console.log('✔ apps/web/wrangler.jsonc: custom domains written.');

const existing = existsSync(devVarsPath) ? readFileSync(devVarsPath, 'utf8') : undefined;
writeFileSync(
  devVarsPath,
  fillDevVars(readFileSync(devVarsExample, 'utf8'), existing, () =>
    randomBytes(32).toString('base64'),
  ),
);
console.log('✔ apps/web/.dev.vars: local settings, with fresh secrets (not shown).');
rl.close();

for (const field of [...site.missed, ...wrangler.missed]) {
  console.log(`! Could not find ${field}: set it by hand.`);
}

console.log(`
Next:
  1. Try it locally:  npm run db:migrate:local -w @arcadia/web && npm start -w @arcadia/web
     then open http://localhost:8787 (sign-in links print in that terminal).
  2. Add your courses: content/sources/catalog.yaml, then \`npm run arcadia -- check\`.
  3. Production secrets (each asks for its value; nothing is printed):
       cd apps/web && npx wrangler secret put BETTER_AUTH_SECRET
       cd apps/web && npx wrangler secret put ACTION_TOKEN_SECRET
     Optional services (payments, email, sign-in providers, contact form): docs/runbooks/secrets.md
  4. In GitHub: Settings → Secrets and variables → Actions → Variables:
       SITE_URL=${origin}   PREVIEW_URL=https://${previewHost}
     and the CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID secrets (docs/runbooks/releasing.md).
  5. Read the terms, privacy and refunds pages with a lawyer before you take payments.
`);
