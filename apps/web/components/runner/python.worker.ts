// Runs learner Python with Pyodide (CPython compiled to WebAssembly), self-hosted under
// /pyodide so no third party sees the request. Loading takes a few seconds once; every run
// then gets a fresh namespace, so one code block's variables never leak into the next.
import type { RunRequest, RunnerEvent } from './protocol';

interface PyProxy {
  destroy(): void;
}
interface Pyodide {
  setStdout(options: { batched: (text: string) => void }): void;
  setStderr(options: { batched: (text: string) => void }): void;
  globals: { get(name: string): () => PyProxy };
  runPythonAsync(code: string, options: { globals: PyProxy }): Promise<unknown>;
}

const post = (event: RunnerEvent) => {
  self.postMessage(event);
};

let pyodide: Promise<Pyodide> | undefined;
let current = 0;

const load = async (): Promise<Pyodide> => {
  const url = '/pyodide/pyodide.mjs';
  const module = (await import(/* @vite-ignore */ url)) as {
    loadPyodide: (options: { indexURL: string }) => Promise<Pyodide>;
  };
  const py = await module.loadPyodide({ indexURL: '/pyodide/' });
  py.setStdout({
    batched: (text) => {
      post({ id: current, kind: 'out', text });
    },
  });
  py.setStderr({
    batched: (text) => {
      post({ id: current, kind: 'err', text });
    },
  });
  return py;
};

/**
 * Pyodide's message is the whole traceback, starting inside Pyodide itself. A learner needs
 * only the part about their code: from its first frame (`File "<exec>"`) to the error.
 */
const learnerTraceback = (message: string): string => {
  const lines = message.trim().split('\n');
  const first = lines.findIndex((line) => line.includes('File "<exec>"'));
  return (first === -1 ? lines.slice(-1) : lines.slice(first)).join('\n');
};

self.onmessage = async (message: MessageEvent<RunRequest>) => {
  const { id, code } = message.data;
  current = id;
  if (!pyodide) {
    post({ id, kind: 'loading' });
    pyodide = load();
  }
  const py = await pyodide;
  const namespace = py.globals.get('dict')();
  post({ id, kind: 'start' });
  try {
    const result = await py.runPythonAsync(code, { globals: namespace });
    // A final expression's value is shown, as at the Python prompt. Pyodide gives back
    // JavaScript values or PyProxy objects, whose toString() is Python's str().
    if (result !== undefined) {
      post({ id, kind: 'out', text: (result as { toString(): string }).toString() });
    }
    post({ id, kind: 'done', ok: true });
  } catch (error) {
    const text = error instanceof Error ? learnerTraceback(error.message) : String(error);
    post({ id, kind: 'err', text });
    post({ id, kind: 'done', ok: false });
  } finally {
    namespace.destroy();
  }
};
