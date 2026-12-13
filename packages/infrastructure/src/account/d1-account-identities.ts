// A learner's email and linked sign-ins, from Better Auth's own tables (migrations/0001_baseline.sql), for
// the preview site's paid-access list. One statement: the user row joined to its accounts.
import type { AccountIdentityReaderInterface } from '@arcadia/application';
import type { AccountIdentity } from '@arcadia/domain';
import type { D1Like } from './d1-progress-store';

const IDENTITY = `SELECT u.email, u.emailVerified, a.providerId, a.accountId
  FROM "user" u LEFT JOIN "account" a ON a.userId = u.id
  WHERE u.id = ? ORDER BY a.providerId, a.accountId`;

export class D1AccountIdentities implements AccountIdentityReaderInterface {
  constructor(private readonly db: D1Like) {}

  async identity(userId: string): Promise<AccountIdentity | null> {
    const { results } = await this.db.prepare(IDENTITY).bind(userId).all();
    const [first] = results;
    if (!first) return null;
    return {
      email: first.email as string,
      emailVerified: Number(first.emailVerified) === 1,
      accounts: results
        .filter((row) => row.providerId !== null)
        .map((row) => ({
          providerId: row.providerId as string,
          accountId: row.accountId as string,
        })),
    };
  }
}
