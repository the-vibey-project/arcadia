import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FsMediaIndex } from '../src/media/fs-media-index';
import { WranglerR2Uploader } from '../src/media/wrangler-r2-uploader';
import { tempDir } from './helpers';
import { CatalogMediaIndex } from '../src/media/catalog-media-index';
import { R2BindingMedia, type R2BucketLike } from '../src/media/r2-binding-media';
import { R2Presigner } from '../src/media/r2-presigner';

describe('R2Presigner', () => {
  it('signs a short-lived GET link on the account endpoint', async () => {
    const url = new URL(
      await new R2Presigner({
        accountId: 'acct',
        accessKeyId: 'AKID',
        secretAccessKey: 'secret',
        bucket: 'media',
      }).link('audio/b/what is this.m4a', 600),
    );
    expect(url.origin).toBe('https://acct.r2.cloudflarestorage.com');
    expect(url.pathname).toBe('/media/audio/b/what%20is%20this.m4a');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(url.searchParams.get('X-Amz-Credential')).toMatch(
      /^AKID\/\d{8}\/auto\/s3\/aws4_request$/,
    );
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
  });
});

const bytes = (n: number) =>
  new ReadableStream({
    start(c) {
      c.enqueue(new Uint8Array(n));
      c.close();
    },
  });
const bucket = (ranged?: { offset?: number; length?: number; suffix?: number }): R2BucketLike => ({
  get: (key, options) =>
    Promise.resolve(
      key === 'missing'
        ? null
        : {
            size: 1000,
            body: bytes(ranged?.length ?? ranged?.suffix ?? 1000),
            httpEtag: '"e"',
            ...(options?.range && ranged ? { range: ranged } : {}),
          },
    ),
});
const request = (range?: string) =>
  new Request('https://site/api/media/b/c', range ? { headers: { range } } : {});

describe('R2BindingMedia', () => {
  it('streams the whole object, or the requested range for seeking', async () => {
    const whole = await new R2BindingMedia(bucket()).response('k', request());
    expect(whole.status).toBe(200);
    expect(whole.headers.get('content-length')).toBe('1000');
    expect(whole.headers.get('accept-ranges')).toBe('bytes');

    const part = await new R2BindingMedia(bucket({ offset: 100, length: 50 })).response(
      'k',
      request('bytes=100-149'),
    );
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 100-149/1000');
    expect(part.headers.get('content-length')).toBe('50');

    const tail = await new R2BindingMedia(bucket({})).response('k', request('bytes=0-'));
    expect(tail.headers.get('content-range')).toBe('bytes 0-999/1000');

    const last = await new R2BindingMedia(bucket({ suffix: 100 })).response(
      'k',
      request('bytes=-100'),
    );
    expect(last.headers.get('content-range')).toBe('bytes 900-999/1000');
  });

  it('answers 404 for a missing object, and 200 when the store ignores the range', async () => {
    expect((await new R2BindingMedia(bucket()).response('missing', request())).status).toBe(404);
    expect((await new R2BindingMedia(bucket()).response('k', request('bytes=0-1'))).status).toBe(
      200,
    );
  });
});

describe('CatalogMediaIndex', () => {
  it('finds a chapter by book and chapter slug', () => {
    const item = {
      lessonId: 'b/intro/a',
      chapterIndex: 0,
      key: 'audio/b/intro/a.m4a',
      seconds: 300,
      bytes: 1,
      sha256: 'x',
    };
    const index = new CatalogMediaIndex([item]);
    expect(index.find('b/intro/a')).toBe(item);
    expect(index.find('b/intro/b')).toBeUndefined();
  });
});

describe('FsMediaIndex', () => {
  it('fingerprints each sample and writes media.json', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'a.m4a'), 'abc');
    const file = await new FsMediaIndex(join(dir, 'generated')).write('b', [
      {
        lessonId: 'b/intro/a',
        chapterIndex: 0,
        key: 'audio/b/intro/a.m4a',
        path: join(dir, 'a.m4a'),
        seconds: 300,
      },
      {
        lessonId: 'b/two/b',
        chapterIndex: 1,
        key: 'audio/b/two/b.m4a',
        path: join(dir, 'a.m4a'),
        seconds: 60,
        free: true,
      },
    ]);
    expect(file.items[1]).toMatchObject({ lessonId: 'b/two/b', free: true });
    expect(file.items[0]).not.toHaveProperty('free');
    expect(file.items.slice(0, 1)).toEqual([
      {
        lessonId: 'b/intro/a',
        chapterIndex: 0,
        key: 'audio/b/intro/a.m4a',
        seconds: 300,
        bytes: 3,
        sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      },
    ]);
    const written = JSON.parse(
      await readFile(join(dir, 'generated/b/media.json'), 'utf8'),
    ) as unknown;
    expect(written).toEqual(file);
  });
});

describe('WranglerR2Uploader', () => {
  it('puts each object locally or remotely through wrangler', async () => {
    const calls: [string, readonly string[]][] = [];
    const runner = {
      run: (command: string, args: readonly string[]) => {
        calls.push([command, args]);
        return Promise.resolve('');
      },
    };
    await new WranglerR2Uploader(runner, { kind: 'local', bucket: 'm', persistTo: '/state' }).put(
      'k/a.m4a',
      '/f',
    );
    await new WranglerR2Uploader(runner, { kind: 'remote', bucket: 'm' }, '/bin/wrangler').put(
      'k',
      '/f',
    );
    expect(calls).toEqual([
      [
        'wrangler',
        [
          'r2',
          'object',
          'put',
          'm/k/a.m4a',
          '--file',
          '/f',
          '--content-type',
          'audio/mp4',
          '--local',
          '--persist-to',
          '/state',
        ],
      ],
      [
        '/bin/wrangler',
        ['r2', 'object', 'put', 'm/k', '--file', '/f', '--content-type', 'audio/mp4', '--remote'],
      ],
    ]);
  });
});
