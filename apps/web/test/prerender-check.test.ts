import { describe, expect, it } from 'vitest';
import { assertPrerendered } from '../lib/prerender-check';

const rendered = (route: string) => ({ route, status: 'rendered' });
const api = { route: '/api/health', status: 'skipped', reason: 'api' };

describe('assertPrerendered', () => {
  it('passes when every page rendered and only API routes were skipped', () => {
    expect(() => {
      assertPrerendered({ routes: [rendered('/'), rendered('/pricing'), api] });
    }).not.toThrow();
  });

  it('fails the build when a page could not be prerendered, naming it and why', () => {
    const index = {
      routes: [
        rendered('/'),
        { route: '/terms', status: 'error', error: 'Cloudflare bindings are unavailable' },
        api,
      ],
    };
    expect(() => {
      assertPrerendered(index);
    }).toThrow(
      /1 page could not be prerendered[\s\S]*\/terms: Cloudflare bindings are unavailable/,
    );
  });

  it('lists at most ten failures and counts the rest', () => {
    const routes = Array.from({ length: 538 }, (_, i) => ({
      route: `/p${String(i)}`,
      status: 'error',
      error: 'boom',
    }));
    let message = '';
    try {
      assertPrerendered({ routes });
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain('538 pages could not be prerendered');
    expect(message).toContain('/p9: boom');
    expect(message).not.toContain('/p10:');
    expect(message).toContain('and 528 more');
  });

  it('fails when nothing was prerendered at all', () => {
    expect(() => {
      assertPrerendered({ routes: [api] });
    }).toThrow(/no page was prerendered/);
  });

  it('fails on an index it cannot read', () => {
    expect(() => {
      assertPrerendered({ pages: [] });
    }).toThrow(/prerender index/);
  });
});
