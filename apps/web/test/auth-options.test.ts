import { describe, expect, it } from 'vitest';
import { TRUSTED_PROVIDERS, authSchemaOptions } from '../lib/auth-options';

describe('account linking', () => {
  it('trusts only providers that verify every email, never Microsoft', () => {
    // A trusted provider links by email even when the email is unverified; Microsoft's
    // "common" tenant allows unverified emails, so trusting it would let anyone take over an
    // account by putting its address on a Microsoft account.
    expect(TRUSTED_PROVIDERS).not.toContain('microsoft');
    expect(authSchemaOptions.account.accountLinking.trustedProviders).toEqual([
      'google',
      'github',
      'apple',
    ]);
  });
});
