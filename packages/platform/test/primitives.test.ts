import { describe, expect, it, vi } from 'vitest';
import { compareSecrets, maskApiKey, maskEmail } from '../src/security/secrets';
import { TokenBucket, adminBucket, webhookBucket } from '../src/ratelimit/token-bucket';
import { PhaseRunner } from '../src/phases/run-phases';
import { MAX_SEGMENT_LEN, confineToRoot, sanitizePathSegment } from '../src/paths/path-safety';

describe('secrets', () => {
  it('compares secrets', () => {
    expect(compareSecrets('whsec_abc', 'whsec_abc')).toBe(true);
    expect(compareSecrets('whsec_abd', 'whsec_abc')).toBe(false);
    expect(compareSecrets('', '')).toBe(false);
  });

  it.each([
    [undefined, '***'],
    ['abc', '***'],
    ['rk_live_12345678', '***5678'],
  ])('masks api key %s', (input, expected) => {
    expect(maskApiKey(input)).toBe(expected);
  });

  it.each([
    [null, '***'],
    ['no-at-sign', '***'],
    ['anna@', '***'],
    ['ab@example.com', '***@example.com'],
    ['reader\n@example.com', '***er@example.com'],
  ])('masks email %s', (input, expected) => {
    expect(maskEmail(input)).toBe(expected);
  });
});

describe('TokenBucket', () => {
  it('spends the burst, refills at the configured rate and never exceeds the budget', () => {
    let t = 0;
    const bucket = new TokenBucket({ budget: 2, refillPerSecond: 1, now: () => t });
    expect(bucket.name).toBe('bucket');
    expect([bucket.consume(), bucket.consume(), bucket.consume()]).toEqual([true, true, false]);
    t = 1.5;
    expect(bucket.consume()).toBe(true);
    t = 100;
    expect(bucket.consume(3)).toBe(false);
    expect(bucket.snapshot()).toEqual({
      name: 'bucket',
      tokens: 2,
      budget: 2,
      refillPerSecond: 1,
      lastRefillAgeSeconds: 0,
    });
  });

  it('ignores a clock that steps backwards', () => {
    let t = 10;
    const bucket = new TokenBucket({ budget: 1, refillPerSecond: 1, now: () => t });
    bucket.consume();
    t = 5;
    expect(bucket.consume()).toBe(false);
  });

  it('rejects negative settings and matches the Python presets', () => {
    expect(() => new TokenBucket({ budget: -1, refillPerSecond: 0 })).toThrow(RangeError);
    expect(() => new TokenBucket({ budget: 0, refillPerSecond: -1 })).toThrow(RangeError);
    expect(webhookBucket().snapshot()).toMatchObject({
      name: 'webhook',
      budget: 240,
      refillPerSecond: 4,
    });
    expect(adminBucket('ops', () => 0).snapshot()).toMatchObject({
      name: 'ops',
      budget: 30,
      refillPerSecond: 0.5,
    });
    expect(webhookBucket('w', () => 0).consume()).toBe(true);
    expect(adminBucket().consume()).toBe(true);
  });
});

describe('PhaseRunner', () => {
  it('keeps running after a failed phase and reports each result', async () => {
    let t = 0;
    const onFailure = vi.fn();
    const runner = new PhaseRunner({ now: () => (t += 0.5), onFailure });
    const boom = new Error('boom');
    const results = await runner.runPhases([
      { name: 'ingest', run: () => 3 },
      {
        name: 'enrich',
        run: () => {
          throw boom;
        },
      },
      { name: 'emit', run: () => Promise.resolve('ok') },
    ]);
    expect(results.map((r) => [r.name, r.ok, r.value])).toEqual([
      ['ingest', true, 3],
      ['enrich', false, null],
      ['emit', true, 'ok'],
    ]);
    expect(results[1]?.error).toBe(boom);
    expect(results[0]?.elapsedSeconds).toBe(0.5);
    expect(onFailure).toHaveBeenCalledWith('enrich', boom);
  });

  it('works with default options', async () => {
    const result = await new PhaseRunner().runPhase({
      name: 'x',
      run: () => Promise.reject(new Error('no')),
    });
    expect(result.ok).toBe(false);
  });
});

describe('path safety', () => {
  it.each([
    ['   ', 'attachment'],
    ['../../etc/passwd', 'etc_passwd'],
    ['Chapter 1 — Grace\u202e.md', 'Chapter_1_—_Grace.md'],
    ['a--b  c', 'a_b_c'],
    ['___', 'attachment'],
  ])('sanitizes %j', (input, expected) => {
    expect(sanitizePathSegment(input)).toBe(expected);
  });

  it('caps segment length without leaving a trailing underscore', () => {
    const long = `${'x'.repeat(MAX_SEGMENT_LEN - 1)} tail`;
    expect(sanitizePathSegment(long)).toBe('x'.repeat(MAX_SEGMENT_LEN - 1));
    expect(sanitizePathSegment('', 'book')).toBe('book');
  });

  it('confines paths to a root', () => {
    expect(confineToRoot('books/a.md', '/srv/content')).toBe('/srv/content/books/a.md');
    expect(() => confineToRoot('../secrets', '/srv/content')).toThrow('escapes allowed root');
    expect(() => confineToRoot('/etc/passwd', '/srv/content')).toThrow('escapes allowed root');
    expect(confineToRoot('..cache/x', '/srv/content')).toBe('/srv/content/..cache/x');
    expect(confineToRoot('.', '/srv/content')).toBe('/srv/content');
  });
});
