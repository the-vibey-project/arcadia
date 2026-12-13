// M0 spike: proves the D1 binding is reachable from a vinext route on Workers.
// One indexed-free query; reads count against D1's 5M rows/day, so this stays trivial.
import { env } from 'cloudflare:workers';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const started = performance.now();
  try {
    const row = await env.DB.prepare('select 1 as ok').first<{ ok: number }>();
    return Response.json({
      ok: row?.ok === 1,
      d1: 'reachable',
      site: env.SITE_ENV,
      ms: Math.round(performance.now() - started),
    });
  } catch (error) {
    return Response.json({ ok: false, d1: String(error) }, { status: 503 });
  }
}
