import { describe, expect, it } from 'vitest';
import { isoDate } from '@arcadia/domain';
import { CloudflareUsage } from '../src/edge';

type Call = { url: string; init: RequestInit };
const fakeFetch = (responses: Response[]) => {
  const calls: Call[] = [];
  const fetch = (url: string, init?: RequestInit) => {
    calls.push({ url, init: init ?? {} });
    return Promise.resolve(responses.shift() ?? new Response('{}', { status: 500 }));
  };
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls };
};
const graph = (accounts: unknown) =>
  new Response(JSON.stringify({ data: { viewer: { accounts: [accounts] } }, errors: null }));

const day = (date: string) => ({ dimensions: { date } });

describe('CloudflareUsage', () => {
  it("asks the GraphQL Analytics API for the account's days, and sums each meter per day", async () => {
    const { fetch, calls } = fakeFetch([
      graph({
        workers: [
          { ...day('2026-12-11'), sum: { requests: 22_000 } },
          { ...day('2026-12-11'), sum: { requests: 27 } },
          { ...day('2026-12-12'), sum: { requests: 6_739 } },
        ],
        d1: [{ ...day('2026-12-12'), sum: { rowsRead: 64_653, rowsWritten: 373 } }],
        r2: [
          { ...day('2026-12-12'), max: { payloadSize: 1_293_000_000, metadataSize: 701_166 } },
          { ...day('2026-12-12'), max: { payloadSize: 1_000, metadataSize: 0 } },
        ],
        ai: [{ ...day('2026-12-12'), sum: { totalNeurons: 5_495.9 } }],
      }),
    ]);
    const usage = await new CloudflareUsage('tok', 'acct', fetch).days(
      isoDate('2026-12-11'),
      isoDate('2026-12-12'),
    );
    expect(calls[0]?.url).toBe('https://api.cloudflare.com/client/v4/graphql');
    expect(new Headers(calls[0]?.init.headers).get('authorization')).toBe('Bearer tok');
    const body = JSON.parse(calls[0]?.init.body as string) as { query: string; variables: unknown };
    expect(body.variables).toEqual({ account: 'acct', from: '2026-12-11', to: '2026-12-12' });
    for (const dataset of [
      'workersInvocationsAdaptive',
      'd1AnalyticsAdaptiveGroups',
      'r2StorageAdaptiveGroups',
      'aiInferenceAdaptiveGroups',
    ]) {
      expect(body.query).toContain(dataset);
    }
    expect(Object.fromEntries(usage)).toEqual({
      '2026-12-11': { requests: 22_027, d1Reads: 0, d1Writes: 0, neurons: 0, r2Bytes: 0 },
      '2026-12-12': {
        requests: 6_739,
        d1Reads: 64_653,
        d1Writes: 373,
        neurons: 5_496,
        r2Bytes: 1_293_702_166,
      },
    });
  });

  it('reads an account with no usage in any dataset as no days', async () => {
    const { fetch } = fakeFetch([graph({})]);
    const d = isoDate('2026-12-12');
    expect((await new CloudflareUsage('tok', 'acct', fetch).days(d, d)).size).toBe(0);
    expect(new CloudflareUsage('tok', 'acct')).toBeInstanceOf(CloudflareUsage);
  });

  it('refuses an HTTP error, a GraphQL error and an answer with no account', async () => {
    const { fetch } = fakeFetch([
      new Response('no', { status: 403 }),
      new Response(JSON.stringify({ data: null, errors: [{ message: 'not authorized' }] })),
      new Response(JSON.stringify({ data: { viewer: { accounts: [] } } })),
    ]);
    const meter = new CloudflareUsage('tok', 'acct', fetch);
    const d = isoDate('2026-12-12');
    await expect(meter.days(d, d)).rejects.toThrow('Cloudflare analytics answered HTTP 403');
    await expect(meter.days(d, d)).rejects.toThrow('Cloudflare analytics: not authorized');
    await expect(meter.days(d, d)).rejects.toThrow('Cloudflare analytics: no such account');
  });
});
