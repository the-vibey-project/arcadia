// The Cloudflare account's free-plan meters per UTC day, from the GraphQL Analytics API (M6
// usage alarms): one query for a date range, each dataset summed per day. It needs an API token
// with Account Analytics: Read and the account id, both production secrets.
import type { UsageMeterInterface } from '@arcadia/application';
import type { IsoDate, Usage } from '@arcadia/domain';

export const ANALYTICS_ENDPOINT = 'https://api.cloudflare.com/client/v4/graphql';

const QUERY = `query Usage($account: String!, $from: Date!, $to: Date!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      workers: workersInvocationsAdaptive(limit: 10000, filter: { date_geq: $from, date_leq: $to }) {
        dimensions { date } sum { requests }
      }
      d1: d1AnalyticsAdaptiveGroups(limit: 10000, filter: { date_geq: $from, date_leq: $to }) {
        dimensions { date } sum { rowsRead rowsWritten }
      }
      r2: r2StorageAdaptiveGroups(limit: 10000, filter: { date_geq: $from, date_leq: $to }) {
        dimensions { date } max { payloadSize metadataSize }
      }
      ai: aiInferenceAdaptiveGroups(limit: 10000, filter: { date_geq: $from, date_leq: $to }) {
        dimensions { date } sum { totalNeurons }
      }
    }
  }
}`;

interface Row {
  readonly dimensions: { readonly date: IsoDate };
}
type Rows<K extends string, T> = readonly (Row & { readonly [key in K]: T })[];
interface Account {
  readonly workers?: Rows<'sum', { requests: number }>;
  readonly d1?: Rows<'sum', { rowsRead: number; rowsWritten: number }>;
  readonly r2?: Rows<'max', { payloadSize: number; metadataSize: number }>;
  readonly ai?: Rows<'sum', { totalNeurons: number }>;
}

export class CloudflareUsage implements UsageMeterInterface {
  constructor(
    private readonly token: string,
    private readonly accountId: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async days(from: IsoDate, to: IsoDate): Promise<ReadonlyMap<IsoDate, Usage>> {
    const fetcher = this.fetcher;
    const response = await fetcher(ANALYTICS_ENDPOINT, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { account: this.accountId, from, to } }),
    });
    if (!response.ok) {
      throw new Error(`Cloudflare analytics answered HTTP ${String(response.status)}`);
    }
    const body = (await response.json()) as {
      data?: { viewer?: { accounts?: Account[] } } | null;
      errors?: { message?: string }[] | null;
    };
    if (body.errors && body.errors.length > 0) {
      throw new Error(`Cloudflare analytics: ${body.errors.map((e) => e.message).join('; ')}`);
    }
    const account = body.data?.viewer?.accounts?.[0];
    if (!account) throw new Error('Cloudflare analytics: no such account');
    const out = new Map<IsoDate, { -readonly [K in keyof Usage]: number }>();
    const at = (date: IsoDate) => {
      let usage = out.get(date);
      if (!usage) {
        usage = { requests: 0, d1Reads: 0, d1Writes: 0, neurons: 0, r2Bytes: 0 };
        out.set(date, usage);
      }
      return usage;
    };
    for (const r of account.workers ?? []) at(r.dimensions.date).requests += r.sum.requests;
    for (const r of account.d1 ?? []) {
      const u = at(r.dimensions.date);
      u.d1Reads += r.sum.rowsRead;
      u.d1Writes += r.sum.rowsWritten;
    }
    for (const r of account.r2 ?? []) {
      at(r.dimensions.date).r2Bytes += r.max.payloadSize + r.max.metadataSize;
    }
    for (const r of account.ai ?? []) at(r.dimensions.date).neurons += r.sum.totalNeurons;
    for (const usage of out.values()) usage.neurons = Math.round(usage.neurons);
    return out;
  }
}
