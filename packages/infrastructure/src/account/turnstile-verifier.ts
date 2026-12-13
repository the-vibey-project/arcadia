// Cloudflare Turnstile's server-side check: the contact form's widget gives the browser a
// token, and only Cloudflare can say whether it came from a person. A token is single-use and
// short-lived. A failed request throws, so the use case answers "try again" rather than
// treating an outage as a bot.
import type { CaptchaInterface } from '@arcadia/application';

export const TURNSTILE_ENDPOINT = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Codes that mean our setup (or Cloudflare) is broken, not that the visitor is a bot. */
const SETUP_ERRORS = new Set(['invalid-input-secret', 'missing-input-secret', 'internal-error']);

export class TurnstileVerifier implements CaptchaInterface {
  constructor(
    private readonly secret: string,
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  async verify(token: string, ip: string | null): Promise<boolean> {
    const form = new FormData();
    form.set('secret', this.secret);
    form.set('response', token);
    if (ip) form.set('remoteip', ip);
    const response = await this.fetcher(TURNSTILE_ENDPOINT, { method: 'POST', body: form });
    if (!response.ok) throw new Error(`Turnstile siteverify answered ${String(response.status)}`);
    const body = (await response.json()) as { success?: boolean; 'error-codes'?: string[] };
    const setup = (body['error-codes'] ?? []).filter((code) => SETUP_ERRORS.has(code));
    if (setup.length > 0) throw new Error(`Turnstile siteverify: ${setup.join(', ')}`);
    return body.success === true;
  }
}
