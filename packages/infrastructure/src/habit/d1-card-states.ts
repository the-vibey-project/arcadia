// Each learner's FSRS state per flashcard in D1's `card_state` (migrations/0001_baseline.sql). A rating
// batch is one D1 batch. Instants are stored as full ISO strings (toISOString), so "due"
// compares correctly as text and the (userId, due) index serves the due-card query.
import type { CardStateStoreInterface, StoredCard } from '@arcadia/application';
import { instant, type Instant } from '@arcadia/domain';
import type { D1Like, D1StatementLike } from '../account/d1-progress-store';

/** D1 allows 100 bound values a statement: rows of four, so 24 a statement. */
const ROWS = 24;
/** Ids looked up per statement, beside the user id. */
const IDS = 90;

const iso = (at: Instant) => new Date(at).toISOString();

const DUE = `SELECT cardId, due, fsrs FROM card_state
  WHERE userId = ? AND due <= ? ORDER BY due, cardId LIMIT ?`;

const get = (n: number) => `SELECT cardId, due, fsrs FROM card_state
  WHERE userId = ? AND cardId IN (${Array.from({ length: n }, () => '?').join(', ')})`;

const save = (n: number) => `INSERT INTO card_state (userId, cardId, due, fsrs)
  VALUES ${Array.from({ length: n }, () => '(?, ?, ?, ?)').join(', ')}
  ON CONFLICT (userId, cardId) DO UPDATE SET due = excluded.due, fsrs = excluded.fsrs`;

// A book's cards sort between `<book>/` and `<book>0` ('0' follows '/'), so the primary key
// (userId, cardId) answers this as one range scan.
const KNOWN = `SELECT cardId FROM card_state WHERE userId = ? AND cardId >= ? AND cardId < ?`;

const forget = (n: number) => `DELETE FROM card_state
  WHERE userId = ? AND cardId IN (${Array.from({ length: n }, () => '?').join(', ')})`;

type Row = { cardId: string; due: string; fsrs: string };
const card = (r: Row): StoredCard => ({ cardId: r.cardId, due: instant(r.due), fsrs: r.fsrs });

export class D1CardStates implements CardStateStoreInterface {
  constructor(private readonly db: D1Like) {}

  async due(userId: string, now: Instant, limit: number): Promise<StoredCard[]> {
    const { results } = await this.db.prepare(DUE).bind(userId, iso(now), limit).all();
    return (results as Row[]).map(card);
  }

  async get(userId: string, cardIds: readonly string[]): Promise<Map<string, StoredCard>> {
    const found = new Map<string, StoredCard>();
    for (let i = 0; i < cardIds.length; i += IDS) {
      const chunk = cardIds.slice(i, i + IDS);
      const { results } = await this.db
        .prepare(get(chunk.length))
        .bind(userId, ...chunk)
        .all();
      for (const row of results as Row[]) found.set(row.cardId, card(row));
    }
    return found;
  }

  async known(userId: string, bookSlug: string): Promise<ReadonlySet<string>> {
    const { results } = await this.db
      .prepare(KNOWN)
      .bind(userId, `${bookSlug}/`, `${bookSlug}0`)
      .all();
    return new Set((results as { cardId: string }[]).map((r) => r.cardId));
  }

  async forget(userId: string, cardIds: readonly string[]): Promise<void> {
    const statements: D1StatementLike[] = [];
    for (let i = 0; i < cardIds.length; i += IDS) {
      const chunk = cardIds.slice(i, i + IDS);
      statements.push(this.db.prepare(forget(chunk.length)).bind(userId, ...chunk));
    }
    if (statements.length === 0) return;
    await this.db.batch(statements);
  }

  async save(userId: string, cards: readonly StoredCard[]): Promise<void> {
    const statements: D1StatementLike[] = [];
    for (let i = 0; i < cards.length; i += ROWS) {
      const chunk = cards.slice(i, i + ROWS);
      const values = chunk.flatMap((c) => [userId, c.cardId, iso(c.due), c.fsrs]);
      statements.push(this.db.prepare(save(chunk.length)).bind(...values));
    }
    if (statements.length === 0) return;
    await this.db.batch(statements);
  }
}
