import { describe, expect, it } from 'vitest';
import { contactRequestFrom } from '../lib/contact-request';

const body = {
  name: 'Ann',
  email: 'ann@example.com',
  topic: 'question',
  message: 'Hi',
  token: 't',
};

describe('contactRequestFrom', () => {
  it('reads the five fields', () => {
    expect(contactRequestFrom(body)).toEqual(body);
  });

  it('ignores anything extra', () => {
    expect(contactRequestFrom({ ...body, ip: '1.2.3.4', admin: true })).toEqual(body);
  });

  it('refuses anything that is not five strings', () => {
    for (const bad of [
      undefined,
      null,
      'text',
      [],
      { ...body, name: undefined },
      { ...body, email: 3 },
      { ...body, token: null },
      { ...body, message: ['Hi'] },
    ]) {
      expect(contactRequestFrom(bad), JSON.stringify(bad)).toBeUndefined();
    }
  });
});
