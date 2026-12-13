import type { IsoDate } from '@arcadia/domain';

/** Cloudflare Turnstile's answer on whether a visitor is a person. */
export interface CaptchaInterface {
  /** True when Cloudflare accepts the token; throws when Cloudflare cannot be asked. */
  verify(token: string, ip: string | null): Promise<boolean>;
}

/** How many contact messages went out each UTC day. */
export interface ContactQuotaInterface {
  /** Counts one message against `day`: false, and nothing counted, once `limit` were sent. */
  take(day: IsoDate, limit: number): Promise<boolean>;
}

export interface ContactInput {
  readonly name: string;
  readonly email: string;
  /** One of CONTACT_TOPICS' keys. */
  readonly topic: string;
  readonly message: string;
  /** The Turnstile widget's token. */
  readonly token: string;
  /** The visitor's address, when the platform gives one. */
  readonly ip: string | null;
}

export type ContactResult =
  | { readonly status: 'sent' }
  | { readonly status: 'invalid'; readonly problem: string }
  | { readonly status: 'bot' }
  /** The day's allowance is used up: Brevo's free 300 a day must stay free for sign-in links. */
  | { readonly status: 'full' }
  /** Cloudflare or the email service could not be reached; nothing was sent. */
  | { readonly status: 'unavailable' };
