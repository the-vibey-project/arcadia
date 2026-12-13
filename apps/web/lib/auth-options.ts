// Better Auth options that shape the DATABASE SCHEMA, shared by the runtime (lib/auth.ts)
// and the migration generator (scripts/auth-migration.ts). Keep anything that adds tables or
// columns (plugins such as passkey and magic link, additional user fields) here, never only
// in lib/auth.ts, or production will fail Better Auth's startup schema check. The plugins
// take their runtime settings (the site's address, the email sender) as arguments, so the
// generator and the Worker build the same plugin list.
// No `cloudflare:workers` import: the generator runs under plain Node.
import type { BetterAuthOptions } from 'better-auth';
import { passkey } from '@better-auth/passkey';
import { lastLoginMethod } from 'better-auth/plugins';
import { magicLink } from 'better-auth/plugins/magic-link';
import { SIGN_IN_LINK_MINUTES } from '@arcadia/application';
import { SITE_NAME } from './site';

export interface AuthRuntime {
  /** The site's own origin (AUTH_URL): passkeys are bound to its hostname. */
  readonly siteUrl: string;
  /**
   * Delivers a magic link, rationed per address, per network and per day. Rejects where no
   * email sender is configured or a ration is used up. `network` is the requester's address.
   */
  readonly sendSignInLink: (email: string, url: string, network?: string) => Promise<void>;
}

export function authPlugins({ siteUrl, sendSignInLink }: AuthRuntime) {
  const site = new URL(siteUrl);
  return [
    // Face ID, Touch ID, Windows Hello or a security key. ECDSA/RSA verification runs in
    // WebCrypto, well inside the free plan's 10 ms of CPU.
    passkey({ rpID: site.hostname, rpName: SITE_NAME, origin: site.origin }),
    magicLink({
      expiresIn: SIGN_IN_LINK_MINUTES * 60,
      // Only a hash of the token is stored, so a leaked D1 row cannot sign anyone in.
      storeToken: 'hashed',
      sendMagicLink: ({ email, url }, ctx) =>
        sendSignInLink(email, url, ctx?.request?.headers.get('cf-connecting-ip') ?? undefined),
    }),
    // A readable cookie naming the method used last, so the sign-in sheet can say so.
    lastLoginMethod(),
  ];
}

/** Providers whose every email is verified, so linking by email cannot hand over an account. */
export const TRUSTED_PROVIDERS = ['google', 'github', 'apple'] as const;

export const authSchemaOptions = {
  // Same email across sign-in methods lands on one account. A trusted provider links even
  // when it does not vouch for the email, so only providers that verify every address are
  // trusted. Microsoft is not: its "common" tenant lets an account carry an unverified email,
  // which would let someone sign in as any learner. Microsoft still links, but only an email
  // it reports as verified.
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: [...TRUSTED_PROVIDERS],
    },
  },
  // Signed cookie cache: most requests check the session without a D1 read.
  session: { cookieCache: { enabled: true, maxAge: 5 * 60 } },
  plugins: authPlugins({
    siteUrl: 'http://localhost',
    sendSignInLink: () => Promise.reject(new Error('schema planning sends no email')),
  }),
} satisfies BetterAuthOptions;
