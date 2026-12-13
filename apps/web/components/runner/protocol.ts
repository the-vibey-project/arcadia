// Messages between the page and a runner worker. One run at a time per worker.
export type RunnerLanguage = 'javascript' | 'python';

export interface RunRequest {
  readonly id: number;
  readonly code: string;
}

export type RunnerEvent =
  | { readonly id: number; readonly kind: 'loading' }
  | { readonly id: number; readonly kind: 'start' }
  | { readonly id: number; readonly kind: 'out' | 'err'; readonly text: string }
  | { readonly id: number; readonly kind: 'done'; readonly ok: boolean };
