// The Worker entry. vinext's own handler serves every request; this file exists only to load
// Better Auth while the Worker starts up, not inside the first sign-in request on each fresh
// instance. Its ~780 KiB chunk cost 100-211 ms of CPU inside cold auth requests on the preview,
// against the free plan's 10 ms per request. Startup has its own budget (1 s) and is not billed
// to the request: with this entry the same cold requests measured 21-65 ms, warm ones and page
// requests unchanged. The rest is Better Auth finishing its own setup on its first request.
import handler from 'vinext/server/fetch-handler';
import { getAuth } from '../lib/auth';
import { sendDailyEmails } from '../lib/daily-email';
import { usageAlarms } from '../lib/usage-alarms';
import { missingPages, type Assets } from '../lib/missing-page';
import { withSecurityHeaders } from '../lib/security-headers';

try {
  getAuth();
} catch {
  // The build prerenders pages by running this entry in Node, where bindings throw on access.
  // There, loading the module is enough; on Cloudflare the instance is built here at startup.
}

/** vinext's Worker module: `fetch` and whatever else it exports (kept as is). */
type WorkerModule = Record<string, unknown> & {
  fetch(request: Request, env: unknown, ctx: unknown): Promise<Response>;
};
const app = handler as WorkerModule;

// Every response, pages, assets and API alike, leaves with the site's security headers (and,
// off production, a noindex header).
// The hourly Cron Trigger (wrangler.jsonc) runs two jobs: the daily email to learners whose
// morning it is (a few D1 reads, at most 40 emails, one D1 batch), then the usage alarms to the site owner
// (production only: one Analytics API read, at most a few emails), in that order. Each logs its
// own failure, so one cannot take the other down. vinext has no handler of its own for it.
const settle = async <T>(name: string, job: (() => Promise<T>) | undefined) => {
  if (!job) return 'off';
  try {
    return JSON.stringify(await job());
  } catch (error) {
    console.error(`${name} failed`, error);
    return 'failed';
  }
};
// A missing page is answered from its prerendered copy, not rendered (lib/missing-page.ts):
// rendering it cost 38-55 ms of CPU a request. Built on the first request, when ASSETS exists.
let missing: ((request: Request) => Promise<Response | null>) | undefined;

export default {
  ...app,
  async fetch(request: Request, env: unknown, ctx: unknown): Promise<Response> {
    const bindings = env as { readonly SITE_ENV?: string; readonly ASSETS?: Assets } | undefined;
    const siteEnv = bindings?.SITE_ENV;
    if (bindings?.ASSETS) missing ??= missingPages(bindings.ASSETS);
    const answer = (await missing?.(request)) ?? (await app.fetch(request, env, ctx));
    return withSecurityHeaders(answer, siteEnv);
  },
  async scheduled(): Promise<void> {
    const daily = sendDailyEmails();
    const learners = await settle('daily emails', daily ? () => daily.run() : undefined);
    const alarms = usageAlarms();
    const usage = await settle('usage alarms', alarms ? () => alarms.run() : undefined);
    console.log(`daily emails: ${learners}; usage alarms: ${usage}`);
  },
};
