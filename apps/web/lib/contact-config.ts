// Whether this deployment takes contact messages, and the use case that sends them. Open only
// when all three settings exist and some email sender does: TURNSTILE_SITE_KEY (a wrangler var,
// public), TURNSTILE_SECRET_KEY and CONTACT_TO (secrets; the inbox is never published). Until
// then the form says contact is not open yet, rather than taking messages nobody receives.
import { env } from 'cloudflare:workers';
import { SendContactMessage } from '@arcadia/application';
import { D1ContactQuota, SystemClock, TurnstileVerifier } from '@arcadia/infrastructure/edge';
import { emailSender } from './sign-in-config';
import { EMAIL_BUDGET, emailKit } from './email-brand';

interface ContactSettings {
  readonly TURNSTILE_SITE_KEY?: string;
  readonly TURNSTILE_SECRET_KEY?: string;
  readonly CONTACT_TO?: string;
}

export interface OpenContact {
  readonly siteKey: string;
  readonly contact: SendContactMessage;
}

export function openContact(): OpenContact | undefined {
  const e = env as unknown as ContactSettings;
  const sender = emailSender();
  if (!e.TURNSTILE_SITE_KEY || !e.TURNSTILE_SECRET_KEY || !e.CONTACT_TO || !sender) {
    return undefined;
  }
  const report = (error: unknown) => {
    console.error('contact message not sent:', error);
  };
  return {
    siteKey: e.TURNSTILE_SITE_KEY,
    contact: new SendContactMessage(
      new TurnstileVerifier(e.TURNSTILE_SECRET_KEY),
      new D1ContactQuota(env.DB),
      new SystemClock(),
      sender,
      e.CONTACT_TO,
      report,
      emailKit,
      EMAIL_BUDGET.contactPerDay,
    ),
  };
}
