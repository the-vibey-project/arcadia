// Port of vibey_bootstrap.phases: one phase's bug must not sink the whole run.
// `runPhase` never throws; callers inspect each PhaseResult and decide.
import type { Phase, PhaseResult, PhaseRunnerInterface } from './interfaces/run-phases.interface';

const defaultMonotonic = (): number => performance.now() / 1000;

export class PhaseRunner implements PhaseRunnerInterface {
  readonly #now: () => number;
  readonly #onFailure: (name: string, error: unknown) => void;

  constructor(
    options: { now?: () => number; onFailure?: (name: string, error: unknown) => void } = {},
  ) {
    this.#now = options.now ?? defaultMonotonic;
    this.#onFailure = options.onFailure ?? (() => undefined);
  }

  async runPhase<T>(phase: Phase<T>): Promise<PhaseResult<T>> {
    const start = this.#now();
    const elapsed = (): number => Math.round((this.#now() - start) * 1000) / 1000;
    try {
      const value = await phase.run();
      return { name: phase.name, ok: true, value, error: null, elapsedSeconds: elapsed() };
    } catch (error) {
      this.#onFailure(phase.name, error);
      return { name: phase.name, ok: false, value: null, error, elapsedSeconds: elapsed() };
    }
  }

  /** Runs phases in order; a failed phase is recorded and the next one still runs. */
  async runPhases(phases: readonly Phase<unknown>[]): Promise<PhaseResult<unknown>[]> {
    const results: PhaseResult<unknown>[] = [];
    for (const phase of phases) results.push(await this.runPhase(phase));
    return results;
  }
}
