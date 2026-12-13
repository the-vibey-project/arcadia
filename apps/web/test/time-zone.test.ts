import { describe, expect, it } from 'vitest';
import { timeZoneIn } from '../lib/time-zone';

describe('timeZoneIn', () => {
  it('reads a string timeZone from a request body, and nothing else', () => {
    expect(timeZoneIn({ timeZone: 'Europe/London', completed: {} })).toBe('Europe/London');
    for (const body of [undefined, null, 'x', {}, { timeZone: 42 }, { timeZone: '' }]) {
      expect(timeZoneIn(body)).toBeNull();
    }
  });
});
