// Composition root for authentication (presentation layer). Better Auth 1.7 takes the D1
// binding directly. No email+password: passwords are the worst UX and scrypt would blow the
// Workers free plan's 10 ms CPU budget. Social sign-in, passkeys and magic links only.
// Every provider is optional: one appears only once its keys are set, so a fresh checkout,
// a preview without secrets and production all boot, each offering what it can.
import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { env } from 'cloudflare:workers';
import { RationedSignInLink, SendSignInLink, SignInLinkLimitError } from '@arcadia/application';
import { D1SignInLinkQuota, SystemClock } from '@arcadia/infrastructure/edge';
import { authPlugins, authSchemaOptions } from './auth-options';
import { configuredProviders, emailSender } from './sign-in-config';
import { EMAIL_BUDGET, emailKit } from './email-brand';

export type { SocialProvider } from './sign-in-config';

/** Hex SHA-256: sign-in rations store hashes, never an address or a network. */
async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function createAuth() {
  const sender = emailSender();
  const links = sender
    ? new RationedSignInLink(
        new SendSignInLink(sender, emailKit),
        new D1SignInLinkQuota(env.DB),
        new SystemClock(),
        sha256,
        EMAIL_BUDGET.signInLinksPerDay,
      )
    : null;
  const providers = configuredProviders();
  return betterAuth({
    database: env.DB,
    baseURL: env.AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    socialProviders: providers,
    // Apple posts its callback back from its own origin.
    trustedOrigins: providers.apple ? ['https://appleid.apple.com'] : [],
    ...authSchemaOptions,
    // On explicitly: Better Auth only enables it when NODE_ENV is "production", which a Worker
    // never sets. Per isolate, so a soft limit; the daily rations in D1 are the hard one.
    rateLimit: {
      enabled: true,
      customRules: { '/sign-in/magic-link': { window: 60, max: 3 } },
    },
    // Cloudflare's own header: the address that actually connected, not one a client claims.
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } },
    plugins: authPlugins({
      siteUrl: env.AUTH_URL,
      sendSignInLink: async (email, url, network) => {
        if (!links) throw new Error('sign-in by email is not configured here');
        try {
          await links.run({ email, url, ...(network ? { network } : {}) });
        } catch (error) {
          if (error instanceof SignInLinkLimitError) {
            throw new APIError('TOO_MANY_REQUESTS', { message: error.message });
          }
          throw error;
        }
      },
    }),
  });
}

export type Auth = ReturnType<typeof createAuth>;

let instance: Auth | undefined;

/** One instance per isolate: building it is cheap, but there is no reason to repeat it. */
export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}

/** The signed-in user for this request, or null. Served from the signed cookie cache. */
export async function currentUser(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  return session?.user ?? null;
}
