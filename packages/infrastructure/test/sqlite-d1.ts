import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Like, D1StatementLike } from '../src/edge';

/** D1 is SQLite: the real migrations, run through Node's SQLite behind D1's API shape. */
export class SqliteStatement implements D1StatementLike {
  constructor(
    readonly db: DatabaseSync,
    readonly sql: string,
    readonly values: SQLInputValue[] = [],
  ) {}

  bind(...values: unknown[]): SqliteStatement {
    return new SqliteStatement(this.db, this.sql, values as SQLInputValue[]);
  }

  all(): Promise<{ results: Record<string, unknown>[] }> {
    return Promise.resolve({ results: this.db.prepare(this.sql).all(...this.values) });
  }
}

export class SqliteD1 implements D1Like {
  readonly db = new DatabaseSync(':memory:');
  batches: number[] = [];

  constructor() {
    const dir = join(import.meta.dirname, '../../../migrations');
    for (const file of readdirSync(dir).sort()) this.db.exec(readFileSync(join(dir, file), 'utf8'));
    this.db.exec('PRAGMA foreign_keys = ON');
    this.db.exec(
      `insert into "user" values ('u1', 'A', 'a@example.com', 1, null, '2026-12-01', '2026-12-01')`,
    );
  }

  prepare(sql: string): SqliteStatement {
    return new SqliteStatement(this.db, sql);
  }

  batch(statements: D1StatementLike[]): Promise<unknown[]> {
    this.batches.push(statements.length);
    this.db.exec('begin');
    const results: { results: Record<string, unknown>[] }[] = [];
    for (const s of statements) {
      if (!(s instanceof SqliteStatement)) throw new TypeError('not a SQLite statement');
      // Like D1: each statement's rows (RETURNING ones included), in order.
      results.push({ results: this.db.prepare(s.sql).all(...s.values) });
    }
    this.db.exec('commit');
    return Promise.resolve(results);
  }
}
