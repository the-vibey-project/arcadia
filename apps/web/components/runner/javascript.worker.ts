// Runs learner JavaScript off the main thread, so an endless loop can be stopped by
// terminating the worker. console.* is captured and sent back line by line.
import type { RunRequest, RunnerEvent } from './protocol';

const post = (event: RunnerEvent) => {
  self.postMessage(event);
};

// JSON.stringify returns undefined for functions and for undefined itself, whatever
// its declared type says.
const stringify = (value: unknown, indent?: number): string | undefined =>
  JSON.stringify(value, null, indent);
/** Short values print on one line, as in a browser console; longer ones are indented. */
const show = (value: unknown): string => {
  if (typeof value === 'string') return value;
  const compact = stringify(value);
  if (compact === undefined) return String(value);
  return compact.length <= 72 ? compact : (stringify(value, 2) ?? compact);
};

// The constructor of async functions builds one from source, so `await` works at the top
// level of a lesson's code.
// eslint-disable-next-line @typescript-eslint/require-await -- only its constructor is used.
const sample = async () => undefined;
type AsyncFunctionConstructor = new (body: string) => () => Promise<unknown>;
const AsyncFunction = (Object.getPrototypeOf(sample) as { constructor: AsyncFunctionConstructor })
  .constructor;

self.onmessage = async (message: MessageEvent<RunRequest>) => {
  const { id, code } = message.data;
  const line =
    (kind: 'out' | 'err') =>
    (...values: unknown[]) => {
      post({ id, kind, text: values.map(show).join(' ') });
    };
  console.log = console.info = line('out');
  console.warn = console.error = line('err');
  post({ id, kind: 'start' });
  try {
    // Running the learner's code is this worker's purpose. It has no DOM, and the page
    // terminates it if it runs too long.
    await new AsyncFunction(code)();
    post({ id, kind: 'done', ok: true });
  } catch (error) {
    post({
      id,
      kind: 'err',
      text: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    });
    post({ id, kind: 'done', ok: false });
  }
};
