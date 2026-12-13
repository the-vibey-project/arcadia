// Secret scan: refuses a tree that holds a live credential. CI runs it on every push and pull
// request (.github/workflows/ci.yml), so a key pasted into a file never reaches a deploy or a
// public history. It knows the shapes of the keys this project uses (Cloudflare's tokens have
// no fixed shape, so keep them in GitHub and `wrangler secret`, never in files) and a few
// common ones. Test keys (sk_test_, rk_test_) are allowed: they cannot move money.
//
//   npm run secrets
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const SECRET_PATTERNS: readonly { readonly name: string; readonly pattern: RegExp }[] = [
  { name: 'Stripe live key', pattern: /\b[rs]k_live_[0-9A-Za-z]{20,}/ },
  { name: 'Stripe webhook secret', pattern: /\bwhsec_[0-9A-Za-z]{24,}/ },
  { name: 'Brevo API key', pattern: /\bxkeysib-[0-9a-f]{64}-[0-9A-Za-z]{16}\b/ },
  { name: 'Anthropic API key', pattern: /\bsk-ant-[0-9A-Za-z_-]{20,}/ },
  {
    name: 'GitHub token',
    pattern: /\b(?:gh[pousr]_[0-9A-Za-z]{36,}|github_pat_[0-9A-Za-z_]{40,})/,
  },
  { name: 'AWS access key', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: 'Google API key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'Slack token', pattern: /\bxox[abprs]-[0-9A-Za-z-]{10,}/ },
  { name: 'private key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

/** Every line of `text` that looks like a live secret, as `file:line: kind`. */
export function findSecrets(file: string, text: string): string[] {
  const hits: string[] = [];
  text.split('\n').forEach((line, index) => {
    for (const { name, pattern } of SECRET_PATTERNS) {
      if (pattern.test(line)) hits.push(`${file}:${String(index + 1)}: ${name}`);
    }
  });
  return hits;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
    .split('\0')
    .filter((f) => f && !f.endsWith('package-lock.json'));
  const hits = files.flatMap((file) => {
    // Paths git itself just listed in this repository, not outside input.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    const bytes = readFileSync(file);
    return bytes.includes(0) ? [] : findSecrets(file, bytes.toString('utf8'));
  });
  if (hits.length > 0) {
    console.error(`secret-scan: ${String(hits.length)} possible secret(s):\n${hits.join('\n')}`);
    console.error('Remove them, rotate each one, and keep secrets in `wrangler secret` or GitHub.');
    process.exit(1);
  }
  console.log(`secret-scan: clean (${String(files.length)} files).`);
}
