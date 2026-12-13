// A deterministic shuffle: the same items and seed always give the same order, so a reload
// serves the same questions. The domain draws no random numbers; the seed is the caller's.
import { fnv1a as hash } from '../shared/fingerprint';
import type { SeededOrderInterface } from './interfaces/assessment.interface';

/** mulberry32: a small, well-mixed generator over 32-bit state. */
function generator(state: number): () => number {
  let s = state;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export class SeededOrder implements SeededOrderInterface {
  order<T>(items: readonly T[], seed: string): T[] {
    const out = [...items];
    const next = generator(hash(seed));
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [out[i], out[j]] = [out[j] as T, out[i] as T];
    }
    return out;
  }
}
