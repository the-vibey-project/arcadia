// The usage alarms' composition (M6), run by the hourly Cron Trigger (worker/index.ts). The
// meters are the whole Cloudflare account's, shared by preview and production, so only
// production checks them, and only with both secrets (an Account Analytics: Read token and the
// account id) and a Brevo sender.
import { env } from 'cloudflare:workers';
import { CheckUsage } from '@arcadia/application';
import { UsagePolicy } from '@arcadia/domain';
import { CloudflareUsage, D1NoticeLog } from '@arcadia/infrastructure/edge';
import { clock } from './billing';
import { emailSender } from './sign-in-config';
import { emailKit } from './email-brand';

/** Secrets the operator sets in production with `wrangler secret put`; absent locally and on preview. */
interface UsageSecrets {
  readonly ANALYTICS_API_TOKEN?: string;
  readonly CF_ACCOUNT_ID?: string;
}

export function usageAlarms(): CheckUsage | null {
  const { ANALYTICS_API_TOKEN: token, CF_ACCOUNT_ID: account } = env as UsageSecrets;
  const sender = emailSender();
  if (env.SITE_ENV !== 'production' || !token || !account || !sender) return null;
  return new CheckUsage(
    new CloudflareUsage(token, account),
    new D1NoticeLog(env.DB),
    sender,
    clock,
    { to: env.ADMIN_NOTIFY_EMAIL },
    (message, error) => {
      console.error(message, error);
    },
    new UsagePolicy(),
    emailKit,
  );
}
