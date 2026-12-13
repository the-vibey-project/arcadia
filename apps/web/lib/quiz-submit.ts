// What a quiz submission came to, for the quiz panel (components/quiz-panel.tsx), which serves a
// quiz assignment and, through FinalAssessment, the final assessment. Both endpoints answer 200
// with a result, or a refusal status from their Pro gate (lib/assessment-routes.ts). Only a set
// the server refused (`invalid`: expired, tampered or another learner's) needs a reload; a lost
// connection, a lost session or a server error leave the answers on the page to send again.
import type { FinalResult, QuizResult } from '@arcadia/application';

type Scored = Extract<FinalResult | QuizResult, { status: 'scored' }>;

export type SubmitOutcome =
  | { readonly kind: 'scored'; readonly result: Scored }
  /** An attempt was already recorded (its answer may have been lost): reopen to show the best. */
  | { readonly kind: 'wait' }
  | { readonly kind: 'expired' }
  | { readonly kind: 'sign-in' }
  /** The plan ended while the questions were open: retrying cannot help, renewing can. */
  | { readonly kind: 'pro' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'offline' };

/** What the panel says, beside the submit button, when the answers are still to be sent. */
export const SUBMIT_PROBLEM = {
  offline:
    'We could not reach the site. Your answers are still here; check your connection and try again.',
  failed: 'Your answers could not be submitted. They are still here; try again in a moment.',
  'sign-in': 'You are signed out. Sign in again, then submit your answers.',
  pro: 'Your Pro plan has ended, so these answers cannot be scored. They are still here if you renew.',
} as const;

export type SubmitProblem = keyof typeof SUBMIT_PROBLEM;

/** Sends the answers once and reads the reply; never throws. */
export async function submitOutcome(send: () => Promise<Response>): Promise<SubmitOutcome> {
  let response: Response;
  try {
    response = await send();
  } catch {
    return { kind: 'offline' };
  }
  if (response.status === 401) return { kind: 'sign-in' };
  if (response.status === 402) return { kind: 'pro' };
  if (!response.ok) return { kind: 'failed' };
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { kind: 'failed' };
  }
  const status = (body as { status?: unknown } | null)?.status;
  if (status === 'scored') return { kind: 'scored', result: body as Scored };
  if (status === 'wait') return { kind: 'wait' };
  if (status === 'invalid') return { kind: 'expired' };
  return { kind: 'failed' };
}

/** "3 of 7 answered", or "All 7 answered" once the button can be pressed. */
export const answeredLabel = (answered: number, asked: number): string =>
  answered === asked
    ? `All ${String(asked)} answered`
    : `${String(answered)} of ${String(asked)} answered`;

/** The part of the browser's Storage the panel needs (localStorage in the page). */
export interface DraftStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const draftKey = (endpoint: string): string => `arcadia:quiz-draft:${endpoint}`;

/**
 * Keeps the answers chosen so far on this device, so a sign-in by Google or an email link, which
 * leaves the page (or opens it in another tab), does not lose them. Storage may be refused, as in
 * private browsing; the quiz then works as before, without the safety net.
 */
export function saveDraft(store: DraftStore, endpoint: string, answers: Record<string, number>) {
  try {
    store.setItem(draftKey(endpoint), JSON.stringify(answers));
  } catch {
    /* storage refused: nothing to keep */
  }
}

/** The kept answers for the questions this set serves; anything else is ignored. */
export function loadDraft(
  store: DraftStore,
  endpoint: string,
  ids: readonly string[],
): Record<string, number> {
  let kept: unknown;
  try {
    kept = JSON.parse(store.getItem(draftKey(endpoint)) ?? 'null');
  } catch {
    return {};
  }
  if (typeof kept !== 'object' || kept === null || Array.isArray(kept)) return {};
  const answers: Record<string, number> = {};
  for (const id of ids) {
    const choice: unknown = (kept as Record<string, unknown>)[id];
    if (typeof choice === 'number' && Number.isInteger(choice) && choice >= 0) answers[id] = choice;
  }
  return answers;
}

/** Drops the kept answers once the attempt has counted, or the set can no longer be sent. */
export function forgetDraft(store: DraftStore, endpoint: string) {
  try {
    store.removeItem(draftKey(endpoint));
  } catch {
    /* storage refused: nothing was kept */
  }
}
