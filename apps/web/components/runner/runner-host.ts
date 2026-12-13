// One worker per language, shared by every code block on the page and created on first use.
// A run that outlives its time limit terminates the worker (the only way to stop an endless
// loop) and the next run starts a fresh one. The limit starts when the learner's code
// does ('start'), so Python's one-off download and compile never count against it; the
// download has its own, longer limit.
import type { RunnerEvent, RunnerLanguage } from './protocol';

export const LIMIT_SECONDS: Record<RunnerLanguage, number> = { javascript: 5, python: 10 };
const LOAD_LIMIT_SECONDS = 60;

export interface RunHandlers {
  onLoading(): void;
  onLine(kind: 'out' | 'err', text: string): void;
}

export type RunOutcome = 'ok' | 'error' | 'timeout';

const spawn = (language: RunnerLanguage): Worker =>
  language === 'javascript'
    ? new Worker(new URL('./javascript.worker.ts', import.meta.url), { type: 'module' })
    : new Worker(new URL('./python.worker.ts', import.meta.url), { type: 'module' });

class RunnerHost {
  #worker: Worker | undefined;
  #next = 1;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly language: RunnerLanguage) {}

  run(code: string, handlers: RunHandlers): Promise<RunOutcome> {
    const job = this.#queue.then(() => this.#run(code, handlers));
    this.#queue = job.catch(() => undefined);
    return job;
  }

  #run(code: string, handlers: RunHandlers): Promise<RunOutcome> {
    const worker = (this.#worker ??= spawn(this.language));
    const id = this.#next++;
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const arm = (seconds: number) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          worker.terminate();
          this.#worker = undefined;
          worker.removeEventListener('message', listen);
          resolve('timeout');
        }, seconds * 1000);
      };
      const listen = (message: MessageEvent<RunnerEvent>) => {
        const event = message.data;
        if (event.id !== id) return;
        if (event.kind === 'loading') {
          handlers.onLoading();
        } else if (event.kind === 'start') {
          arm(LIMIT_SECONDS[this.language]);
        } else if (event.kind === 'done') {
          clearTimeout(timer);
          worker.removeEventListener('message', listen);
          resolve(event.ok ? 'ok' : 'error');
        } else {
          handlers.onLine(event.kind, event.text);
        }
      };
      worker.addEventListener('message', listen);
      worker.postMessage({ id, code });
      arm(LOAD_LIMIT_SECONDS);
    });
  }
}

const hosts = new Map<RunnerLanguage, RunnerHost>();
export const runnerFor = (language: RunnerLanguage): RunnerHost => {
  let host = hosts.get(language);
  if (!host) {
    host = new RunnerHost(language);
    hosts.set(language, host);
  }
  return host;
};
