// Certificates in D1's `certificate` (migrations/0001_baseline.sql): one per learner and book, frozen when
// issued. `/verify/<id>` reads one by its id; deleting the account deletes it (cascade).
import type { Certificate, CertificateStoreInterface } from '@arcadia/application';
import { instant, type Letter } from '@arcadia/domain';
import type { D1Like } from '../account/d1-progress-store';

type Row = Omit<Certificate, 'issuedAt' | 'letter'> & { issuedAt: string; letter: string };

const COLUMNS = 'id, userId, book, title, percent, letter, hours, credits, name, issuedAt';
const certificateOf = (r: Row): Certificate => ({
  ...r,
  letter: r.letter as Letter,
  issuedAt: instant(r.issuedAt),
});

export class D1Certificates implements CertificateStoreInterface {
  constructor(private readonly db: D1Like) {}

  async issue(c: Certificate): Promise<Certificate> {
    await this.db
      .prepare(
        `INSERT INTO certificate (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (userId, book) DO NOTHING`,
      )
      .bind(
        c.id,
        c.userId,
        c.book,
        c.title,
        c.percent,
        c.letter,
        c.hours,
        c.credits,
        c.name,
        c.issuedAt,
      )
      .all();
    return (await this.mine(c.userId, c.book)) as Certificate;
  }

  async byId(id: string): Promise<Certificate | null> {
    const { results } = await this.db
      .prepare(`SELECT ${COLUMNS} FROM certificate WHERE id = ?`)
      .bind(id)
      .all();
    const row = results[0] as Row | undefined;
    return row ? certificateOf(row) : null;
  }

  async mine(userId: string, book: string): Promise<Certificate | null> {
    const { results } = await this.db
      .prepare(`SELECT ${COLUMNS} FROM certificate WHERE userId = ? AND book = ?`)
      .bind(userId, book)
      .all();
    const row = results[0] as Row | undefined;
    return row ? certificateOf(row) : null;
  }
}
