import { describe, expect, it } from 'vitest';
import { D1AccountIdentities } from '../src/edge';
import { SqliteD1 } from './sqlite-d1';

const link = (d1: SqliteD1, id: string, providerId: string, accountId: string) => {
  d1.db.exec(
    `insert into "account" (id, accountId, providerId, userId, createdAt, updatedAt)
     values ('${id}', '${accountId}', '${providerId}', 'u1', '2026-12-01', '2026-12-01')`,
  );
};

describe('D1AccountIdentities', () => {
  it('reads a learner’s email, whether it is verified, and every linked sign-in', async () => {
    const d1 = new SqliteD1();
    const identities = new D1AccountIdentities(d1);
    expect(await identities.identity('u1')).toEqual({
      email: 'a@example.com',
      emailVerified: true,
      accounts: [],
    });
    link(d1, 'a1', 'github', '1234567');
    link(d1, 'a2', 'google', '1180');
    d1.db.exec(`update "user" set emailVerified = 0`);
    expect(await identities.identity('u1')).toEqual({
      email: 'a@example.com',
      emailVerified: false,
      accounts: [
        { providerId: 'github', accountId: '1234567' },
        { providerId: 'google', accountId: '1180' },
      ],
    });
    expect(await identities.identity('nobody')).toBeNull();
  });
});
