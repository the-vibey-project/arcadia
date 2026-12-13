export interface Phase<T> {
  readonly name: string;
  run(): T | Promise<T>;
}

export type PhaseResult<T> =
  | { name: string; ok: true; value: T; error: null; elapsedSeconds: number }
  | { name: string; ok: false; value: null; error: unknown; elapsedSeconds: number };

export interface PhaseRunnerInterface {
  /** Never throws: a failure comes back as `{ ok: false, error }`. */
  runPhase<T>(phase: Phase<T>): Promise<PhaseResult<T>>;
  runPhases(phases: readonly Phase<unknown>[]): Promise<PhaseResult<unknown>[]>;
}
