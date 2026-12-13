// The daily email's unsubscribe link (lib/unsubscribe.ts): GET confirms, POST turns it off.
// Cross-site posts are expected here (a mail app's one-click unsubscribe), so there is no
// same-origin check: the signed token is the proof.
import { env } from 'cloudflare:workers';
import { dailyEmails } from '../../../../lib/daily-email';
import { unsubscribe } from '../../../../lib/unsubscribe';

export const dynamic = 'force-dynamic';

const deps = () => ({
  secret: env.ACTION_TOKEN_SECRET,
  nowSeconds: () => Math.floor(Date.now() / 1000),
  turnOff: (userId: string) => dailyEmails().setDailyEmail(userId, false),
});

export const GET = (request: Request) => unsubscribe(request, deps());
export const POST = (request: Request) => unsubscribe(request, deps());
