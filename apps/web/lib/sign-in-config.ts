// Which sign-in methods this deployment offers, read from its secrets and settings. Kept apart
// from lib/auth.ts on purpose: the sign-in sheet asks for this list first, and answering it must
// not load Better Auth. Better Auth is a ~780 KiB chunk whose first load costs tens of
// milliseconds of CPU on a fresh Worker instance, against the free plan's 10 ms per request.
import type { betterAuth } from 'better-auth';
import { env } from 'cloudflare:workers';
import type { EmailSenderInterface } from '@arcadia/application';
import { BrevoEmailSender, ConsoleEmailSender } from '@arcadia/infrastructure/edge';
import { SITE_NAME } from './site';

type Providers = NonNullable<Parameters<typeof betterAuth>[0]['socialProviders']>;
export type SocialProvider = 'google' | 'microsoft' | 'github' | 'apple';

/** Secrets and settings that may be absent, so they are not in the generated Env type. */
interface OptionalSettings {
  readonly SITE_ENV?: string;
  /** Sign in with Apple needs the $99/yr Apple Developer Program: off until these exist. */
  readonly APPLE_CLIENT_ID?: string;
  /** The client-secret JWT Apple's tooling signs from the .p8 key; it lasts six months. */
  readonly APPLE_CLIENT_SECRET?: string;
  readonly APPLE_APP_BUNDLE_ID?: string;
}

const settings = () => env as unknown as Omit<typeof env, 'SITE_ENV'> & OptionalSettings;

/** Only providers whose credentials are configured. */
export function configuredProviders(): Providers {
  const e = settings();
  const providers: Providers = {};
  if (e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET) {
    providers.google = { clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET };
  }
  if (e.MICROSOFT_CLIENT_ID && e.MICROSOFT_CLIENT_SECRET) {
    // "common" accepts personal Microsoft accounts and work/school (Entra) accounts.
    providers.microsoft = {
      clientId: e.MICROSOFT_CLIENT_ID,
      clientSecret: e.MICROSOFT_CLIENT_SECRET,
      tenantId: 'common',
    };
  }
  if (e.GITHUB_CLIENT_ID && e.GITHUB_CLIENT_SECRET) {
    providers.github = { clientId: e.GITHUB_CLIENT_ID, clientSecret: e.GITHUB_CLIENT_SECRET };
  }
  if (e.APPLE_CLIENT_ID && e.APPLE_CLIENT_SECRET) {
    providers.apple = {
      clientId: e.APPLE_CLIENT_ID,
      clientSecret: e.APPLE_CLIENT_SECRET,
      ...(e.APPLE_APP_BUNDLE_ID ? { appBundleIdentifier: e.APPLE_APP_BUNDLE_ID } : {}),
    };
  }
  return providers;
}

/**
 * Who delivers magic links: Brevo where its key is set (EMAIL_FROM is a wrangler var: an
 * address whose domain must be authenticated in Brevo first); the dev server's terminal when SITE_ENV is
 * "development"; nobody otherwise (the sheet hides the option).
 */
export function emailSender(): EmailSenderInterface | undefined {
  const e = settings();
  if (e.BREVO_API_KEY) {
    return new BrevoEmailSender(e.BREVO_API_KEY, { name: SITE_NAME, email: e.EMAIL_FROM });
  }
  if (e.SITE_ENV === 'development') return new ConsoleEmailSender();
  return undefined;
}

/** What the sign-in sheet may offer here. Passkeys need nothing but the site itself. */
export function signInMethods(): { social: SocialProvider[]; email: boolean; passkey: true } {
  return {
    social: Object.keys(configuredProviders()) as SocialProvider[],
    email: emailSender() !== undefined,
    passkey: true,
  };
}
