/** A hold on part of the cap, taken before a paid call and closed after it. */
export interface Reservation {
  readonly id: number;
  readonly micros: number;
}

/** Caps spending in integer micro-dollars: reserve the worst case, then settle the real cost. */
export interface BudgetGuardInterface {
  /** Holds `micros` of the cap, or returns null when it would not fit. */
  reserve(micros: number): Reservation | null;
  /** Closes a reservation and records what the call really cost (which may exceed it). */
  settle(reservation: Reservation, actualMicros: number): void;
  /** Closes a reservation that was never spent. */
  release(reservation: Reservation): void;
  readonly spentMicros: number;
  /** Cap minus spend minus open reservations, never below zero. */
  readonly remainingMicros: number;
}
