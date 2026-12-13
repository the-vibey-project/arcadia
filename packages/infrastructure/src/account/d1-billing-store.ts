// Billing in D1 (migrations/0001_baseline.sql). Each method is one statement: the entitlement read sits on
// every premium request, and webhooks are rare, so nothing here batches.
import type { BillingStoreInterface } from '@arcadia/application';
import { isoDate, type Entitlement, type Instant, type Plan } from '@arcadia/domain';
import type { D1Like } from './d1-progress-store';

export class D1BillingStore implements BillingStoreInterface {
  constructor(private readonly db: D1Like) {}

  private async rows(sql: string, ...values: unknown[]): Promise<Record<string, unknown>[]> {
    return (
      await this.db
        .prepare(sql)
        .bind(...values)
        .all()
    ).results;
  }

  private async run(sql: string, ...values: unknown[]): Promise<void> {
    await this.db
      .prepare(sql)
      .bind(...values)
      .all();
  }

  async customerOf(userId: string): Promise<string | null> {
    const [row] = await this.rows(
      'SELECT stripeCustomerId FROM billing_customer WHERE userId = ?',
      userId,
    );
    return row ? (row.stripeCustomerId as string) : null;
  }

  async userOf(customerId: string): Promise<string | null> {
    const [row] = await this.rows(
      'SELECT userId FROM billing_customer WHERE stripeCustomerId = ?',
      customerId,
    );
    return row ? (row.userId as string) : null;
  }

  async linkCustomer(userId: string, customerId: string, at: Instant): Promise<void> {
    await this.run(
      `INSERT INTO billing_customer (userId, stripeCustomerId, createdAt) VALUES (?, ?, ?)
       ON CONFLICT DO NOTHING`,
      userId,
      customerId,
      at,
    );
  }

  async entitlement(userId: string): Promise<Entitlement | null> {
    const [row] = await this.rows(
      'SELECT plan, activeThrough FROM entitlement WHERE userId = ?',
      userId,
    );
    if (!row) return null;
    const through = row.activeThrough as string | null;
    return { plan: row.plan as Plan, activeThrough: through === null ? null : isoDate(through) };
  }

  async setEntitlement(userId: string, entitlement: Entitlement, at: Instant): Promise<void> {
    await this.run(
      `INSERT INTO entitlement (userId, plan, activeThrough, updatedAt) VALUES (?, ?, ?, ?)
       ON CONFLICT (userId) DO UPDATE SET plan = excluded.plan,
         activeThrough = excluded.activeThrough, updatedAt = excluded.updatedAt`,
      userId,
      entitlement.plan,
      entitlement.activeThrough,
      at,
    );
  }

  async hasLifetime(userId: string): Promise<boolean> {
    const rows = await this.rows(
      'SELECT 1 FROM lifetime_purchase WHERE userId = ? AND refundedAt IS NULL LIMIT 1',
      userId,
    );
    return rows.length > 0;
  }

  async grantLifetime(userId: string, paymentId: string, at: Instant): Promise<void> {
    await this.run(
      `INSERT INTO lifetime_purchase (paymentId, userId, purchasedAt) VALUES (?, ?, ?)
       ON CONFLICT DO NOTHING`,
      paymentId,
      userId,
      at,
    );
  }

  async revokeLifetime(paymentId: string, at: Instant): Promise<void> {
    await this.run(
      'UPDATE lifetime_purchase SET refundedAt = ? WHERE paymentId = ? AND refundedAt IS NULL',
      at,
      paymentId,
    );
  }

  async lifetimeSold(): Promise<number> {
    const rows = await this.rows(
      'SELECT count(*) AS sold FROM lifetime_purchase WHERE refundedAt IS NULL',
    );
    return (rows[0] as { sold: number }).sold;
  }

  async seen(eventId: string): Promise<boolean> {
    return (await this.rows('SELECT 1 FROM stripe_event WHERE id = ?', eventId)).length > 0;
  }

  async remember(eventId: string, type: string, at: Instant): Promise<void> {
    await this.run(
      'INSERT INTO stripe_event (id, type, receivedAt) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
      eventId,
      type,
      at,
    );
  }
}
