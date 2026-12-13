// Port of vibey_bootstrap.governance.budget_guard (Python-only, hence this TypeScript
// version: a capability gap). Money is counted in integer micro-dollars so repeated
// additions never drift the way floating-point dollars do.
import type { BudgetGuardInterface, Reservation } from './interfaces/budget-guard.interface';

const checkAmount = (micros: number): void => {
  if (!Number.isSafeInteger(micros) || micros < 0) {
    throw new RangeError(
      `amount must be a non-negative whole number of micro-dollars: ${String(micros)}`,
    );
  }
};

/** Whole micro-dollars in an amount of US dollars. */
export const usdToMicros = (usd: number): number => Math.round(usd * 1e6);

export class BudgetGuard implements BudgetGuardInterface {
  readonly #cap: number;
  readonly #open = new Map<number, number>();
  #spent = 0;
  #nextId = 1;

  constructor(capMicros: number) {
    checkAmount(capMicros);
    this.#cap = capMicros;
  }

  get spentMicros(): number {
    return this.#spent;
  }

  get remainingMicros(): number {
    let held = 0;
    for (const micros of this.#open.values()) held += micros;
    return Math.max(0, this.#cap - this.#spent - held);
  }

  reserve(micros: number): Reservation | null {
    checkAmount(micros);
    if (micros > this.remainingMicros) return null;
    const reservation = { id: this.#nextId++, micros };
    this.#open.set(reservation.id, micros);
    return reservation;
  }

  settle(reservation: Reservation, actualMicros: number): void {
    checkAmount(actualMicros);
    this.#close(reservation);
    this.#spent += actualMicros;
  }

  release(reservation: Reservation): void {
    this.#close(reservation);
  }

  #close(reservation: Reservation): void {
    if (!this.#open.delete(reservation.id)) throw new Error('reservation already closed');
  }
}
