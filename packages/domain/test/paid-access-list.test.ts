import { describe, expect, it } from 'vitest';
import { PaidAccessList } from '../src';

const someone = (
  email: string,
  accounts: { providerId: string; accountId: string }[] = [],
  emailVerified = true,
) => ({ email, emailVerified, accounts });

const list = PaidAccessList.parse(
  ' google:Owner@Example.com , github:1234567,email:me@example.com,, ',
);

describe('PaidAccessList', () => {
  it('admits everyone when open (production)', () => {
    expect(PaidAccessList.open().admits(someone('anyone@example.org'))).toBe(true);
    expect(PaidAccessList.open().admits(null)).toBe(true);
    expect(PaidAccessList.open().restricted).toBe(false);
    expect(list.restricted).toBe(true);
  });

  it('admits a Google sign-in whose verified email is listed, ignoring case', () => {
    const google = { providerId: 'google', accountId: '1180' };
    expect(list.admits(someone('owner@example.com', [google]))).toBe(true);
    expect(list.admits(someone('owner@example.com', [google], false))).toBe(false);
    expect(list.admits(someone('owner@example.com'))).toBe(false);
  });

  it('admits a GitHub account by its numeric id, whatever the email', () => {
    expect(
      list.admits(someone('x@y.z', [{ providerId: 'github', accountId: '1234567' }], false)),
    ).toBe(true);
    expect(list.admits(someone('x@y.z', [{ providerId: 'github', accountId: '1' }]))).toBe(false);
    expect(list.admits(someone('x@y.z', [{ providerId: 'google', accountId: '1234567' }]))).toBe(
      false,
    );
  });

  it('admits a sign-in link email only once verified', () => {
    expect(list.admits(someone('ME@example.com'))).toBe(true);
    expect(list.admits(someone('me@example.com', [], false))).toBe(false);
  });

  it('refuses strangers and a guest, and an empty list refuses everyone', () => {
    expect(list.admits(someone('stranger@example.com'))).toBe(false);
    expect(list.admits(null)).toBe(false);
    expect(PaidAccessList.parse('').admits(someone('me@example.com'))).toBe(false);
    expect(PaidAccessList.parse('').restricted).toBe(true);
  });

  it('rejects an entry it does not understand, so a typo cannot open preview', () => {
    expect(() => PaidAccessList.parse('gogle:a@b.c')).toThrow(
      'unknown paid-access entry "gogle:a@b.c"',
    );
    expect(() => PaidAccessList.parse('email:')).toThrow('unknown paid-access entry "email:"');
    expect(() => PaidAccessList.parse('github:octocat')).toThrow(
      'unknown paid-access entry "github:octocat"',
    );
  });
});
