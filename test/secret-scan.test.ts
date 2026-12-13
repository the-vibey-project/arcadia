// The CI secret scan (scripts/secret-scan.ts). The sample keys are assembled at run time, so
// this file itself never holds one and the scan stays clean on it.
import { describe, expect, it } from 'vitest';
import { findSecrets } from '../scripts/secret-scan';

const join = (...parts: string[]) => parts.join('');

describe('secret scan', () => {
  it.each([
    ['Stripe live key', join('rk', '_live_', 'a'.repeat(24))],
    ['Stripe webhook secret', join('whsec', '_', 'b'.repeat(32))],
    ['Brevo API key', join('xkeysib', '-', 'c'.repeat(64), '-', 'D'.repeat(16))],
    ['Anthropic API key', join('sk', '-ant-', 'e'.repeat(30))],
    ['GitHub token', join('ghp', '_', 'F'.repeat(36))],
    ['AWS access key', join('AK', 'IA', 'G'.repeat(16))],
    ['Google API key', join('AI', 'za', 'h'.repeat(35))],
    ['Slack token', join('xo', 'xb-', '1'.repeat(12))],
    ['private key', join('-----BEGIN RSA ', 'PRIVATE KEY-----')],
  ])('finds a %s', (name, secret) => {
    expect(findSecrets('a.txt', `ok\nkey = "${secret}"\n`)).toEqual([`a.txt:2: ${name}`]);
  });

  it('lets test keys, placeholders and prose through', () => {
    const text = [
      join('STRIPE_RESTRICTED_KEY=rk', '_test_', 'x'.repeat(24)),
      'STRIPE_WEBHOOK_SECRET=whsec_...',
      'BREVO_API_KEY=',
      'an rk_ key, a restricted key',
    ].join('\n');
    expect(findSecrets('b.txt', text)).toEqual([]);
  });
});
