// Signs short-lived GET links to objects in an R2 bucket through R2's S3-compatible API
// (SigV4 query signing with aws4fetch, which uses only Web Crypto, so it runs on Workers).
// The credentials are an R2 API token scoped to read the media bucket.
import { AwsClient } from 'aws4fetch';
import type { MediaLinkerInterface } from '@arcadia/application';

export interface R2Credentials {
  readonly accountId: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly bucket: string;
}

export class R2Presigner implements MediaLinkerInterface {
  readonly #client: AwsClient;

  constructor(private readonly credentials: R2Credentials) {
    this.#client = new AwsClient({
      accessKeyId: credentials.accessKeyId,
      secretAccessKey: credentials.secretAccessKey,
      service: 's3',
      region: 'auto',
    });
  }

  async link(key: string, ttlSeconds: number): Promise<string> {
    const { accountId, bucket } = this.credentials;
    const path = key.split('/').map(encodeURIComponent).join('/');
    const url = new URL(`https://${accountId}.r2.cloudflarestorage.com/${bucket}/${path}`);
    url.searchParams.set('X-Amz-Expires', String(ttlSeconds));
    const signed = await this.#client.sign(new Request(url, { method: 'GET' }), {
      aws: { signQuery: true },
    });
    return signed.url;
  }
}
