// The weekly challenge (spec §4): up to 10 reviewed checks from lessons finished in the last 4
// weeks, interleaved across books, in an order fixed by the learner and the week.
import type {
  ChallengeCandidate,
  ChallengePolicyInterface,
  SeededOrderInterface,
} from './interfaces/assessment.interface';
import { SeededOrder } from './seeded-order';

export const CHALLENGE_SIZE = 10;
export const CHALLENGE_MIN = 5;
export const CHALLENGE_WINDOW_DAYS = 28;

const bookOf = (id: string) => id.split('/', 1)[0] as string;

export class ChallengePolicy implements ChallengePolicyInterface {
  constructor(private readonly seeded: SeededOrderInterface = new SeededOrder()) {}

  pick(pool: readonly ChallengeCandidate[], seed: string): string[] {
    if (pool.length < CHALLENGE_MIN) return [];
    const byBook = new Map<string, string[]>();
    for (const c of pool) byBook.set(c.book, [...(byBook.get(c.book) ?? []), c.id]);
    const queues = this.seeded
      .order([...byBook.keys()].sort(), seed)
      .map((book) => this.seeded.order(byBook.get(book) as string[], `${seed}:${book}`));
    const interleaved: string[] = [];
    for (let round = 0; interleaved.length < pool.length; round++) {
      for (const q of queues) if (round < q.length) interleaved.push(q[round] as string);
    }
    return interleaved.slice(0, CHALLENGE_SIZE);
  }

  books(ids: readonly string[]): string[] {
    return [...new Set(ids.map(bookOf))].sort();
  }

  score(correct: number, asked: number): number {
    return asked === 0 ? 0 : Math.round((100 * correct) / asked);
  }
}
