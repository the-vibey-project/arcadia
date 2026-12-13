import { describe, expect, it } from 'vitest';
import { BEACON_SRC, beaconConfig } from '../lib/web-analytics';

describe('the Web Analytics beacon', () => {
  it("loads Cloudflare's beacon with the site's token", () => {
    expect(BEACON_SRC).toBe('https://static.cloudflareinsights.com/beacon.min.js');
    expect(beaconConfig('abc123')).toBe('{"token":"abc123"}');
  });

  it('is left out where no token is set: locally, on preview, and before the operator adds the site', () => {
    expect(beaconConfig('')).toBeNull();
    expect(beaconConfig('   ')).toBeNull();
  });
});
