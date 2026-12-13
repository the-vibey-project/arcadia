// The daily email's composition (the hourly Cron Trigger, the unsubscribe route and the
// account switch). Without a Brevo key or ACTION_TOKEN_SECRET (no unsubscribe links) no
// email is sent at all.
import { env } from 'cloudflare:workers';
import { SendDailyEmails } from '@arcadia/application';
import { D1DailyEmails } from '@arcadia/infrastructure/edge';
import { clock } from './billing';
import { emailSender } from './sign-in-config';
import { unsubscribeLink } from './unsubscribe';

export const dailyEmails = () => new D1DailyEmails(env.DB);

export function sendDailyEmails(): SendDailyEmails | null {
  const sender = emailSender();
  const secret = env.ACTION_TOKEN_SECRET;
  if (!sender || !secret) return null;
  const origin = env.AUTH_URL;
  return new SendDailyEmails(
    dailyEmails(),
    sender,
    clock,
    {
      origin,
      unsubscribe: (userId) =>
        unsubscribeLink(origin, userId, secret, () => Math.floor(Date.now() / 1000)),
    },
    (message, error) => {
      console.error(message, error);
    },
  );
}
