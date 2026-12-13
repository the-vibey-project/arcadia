// What the quiz panel (a quiz assignment, and the final assessment through FinalAssessment) makes
// of a submission: a network failure, a lost session and a server error keep the learner's
// answers and say so; only a set the server refused as expired says to reload.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  SUBMIT_PROBLEM,
  answeredLabel,
  forgetDraft,
  loadDraft,
  saveDraft,
  submitOutcome,
} from '../lib/quiz-submit';

const reply =
  (body: unknown, status = 200) =>
  () =>
    Promise.resolve(Response.json(body, { status }));

describe('submitOutcome', () => {
  it('passes a score through', async () => {
    const scored = { status: 'scored', score: 80, best: 90, correct: 4, asked: 5 };
    expect(await submitOutcome(reply(scored))).toEqual({ kind: 'scored', result: scored });
  });

  it('reads a wait (an attempt already recorded) as a cue to reopen and show the best', async () => {
    expect(await submitOutcome(reply({ status: 'wait', until: '2026-12-13T10:00:00Z' }))).toEqual({
      kind: 'wait',
    });
  });

  it('keeps the expired-attempt answer for a set the server refused', async () => {
    expect(await submitOutcome(reply({ status: 'invalid' }))).toEqual({ kind: 'expired' });
  });

  it('asks a signed-out learner to sign in again', async () => {
    expect(await submitOutcome(reply({ error: 'sign in first' }, 401))).toEqual({
      kind: 'sign-in',
    });
  });

  it('reads every other refusal, and a body it cannot read, as a failure to retry', async () => {
    for (const status of [403, 413, 500, 503]) {
      expect(await submitOutcome(reply({ error: 'no' }, status)), String(status)).toEqual({
        kind: 'failed',
      });
    }
    expect(
      await submitOutcome(() => Promise.resolve(new Response('<html>', { status: 200 }))),
    ).toEqual({
      kind: 'failed',
    });
    expect(await submitOutcome(reply({ status: 'something new' }))).toEqual({ kind: 'failed' });
  });

  it('reads a request that never reached the site as offline', async () => {
    expect(await submitOutcome(() => Promise.reject(new TypeError('Failed to fetch')))).toEqual({
      kind: 'offline',
    });
  });
});

describe('SUBMIT_PROBLEM', () => {
  it('says the answers are kept wherever they are, and what to do next', () => {
    expect(SUBMIT_PROBLEM.offline).toBe(
      'We could not reach the site. Your answers are still here; check your connection and try again.',
    );
    expect(SUBMIT_PROBLEM.failed).toBe(
      'Your answers could not be submitted. They are still here; try again in a moment.',
    );
    expect(SUBMIT_PROBLEM['sign-in']).toBe(
      'You are signed out. Sign in again, then submit your answers.',
    );
  });
});

describe('answeredLabel', () => {
  it('counts the questions answered so far', () => {
    expect(answeredLabel(0, 7)).toBe('0 of 7 answered');
    expect(answeredLabel(3, 7)).toBe('3 of 7 answered');
    expect(answeredLabel(7, 7)).toBe('All 7 answered');
  });
});

describe('the quiz panel', () => {
  const panel = readFileSync(
    new URL('../components/quiz-panel.tsx', import.meta.url),
    'utf8',
  ).replace(/\s+/g, ' ');

  it('submits through submitOutcome and shows the count beside the button', () => {
    expect(panel).toContain('submitOutcome(');
    expect(panel).toContain('answeredLabel(');
    expect(panel).toContain('SUBMIT_PROBLEM[');
  });

  it('keeps the expired copy for the expired case only', () => {
    expect(panel.match(/This attempt has expired/g)).toHaveLength(1);
    expect(panel).toContain("outcome.kind === 'expired'");
  });
});

describe('a learner whose Pro ended mid-quiz', () => {
  it('is told why, instead of a retry that can never work', async () => {
    expect(await submitOutcome(reply({ error: 'pro' }, 402))).toEqual({ kind: 'pro' });
    expect(SUBMIT_PROBLEM.pro).toBe(
      'Your Pro plan has ended, so these answers cannot be scored. They are still here if you renew.',
    );
  });
});

/** A Storage that can be told to throw, as Safari's private mode does. */
function memory(broken = false) {
  const data = new Map<string, string>();
  const guard = () => {
    if (broken) throw new Error('storage is off');
  };
  return {
    data,
    getItem: (k: string) => (guard(), data.get(k) ?? null),
    setItem: (k: string, v: string) => {
      guard();
      data.set(k, v);
    },
    removeItem: (k: string) => {
      guard();
      data.delete(k);
    },
  };
}

describe('unsent answers kept on this device', () => {
  const quiz = '/api/assignments/learn-demo/explain-retrieval-practice';

  it('come back after a sign-in that left the page', () => {
    const store = memory();
    saveDraft(store, quiz, { 'q#0': 2, 'q#1': 0 });
    expect(loadDraft(store, quiz, ['q#0', 'q#1', 'q#2'])).toEqual({ 'q#0': 2, 'q#1': 0 });
  });

  it('keep only questions the page serves now, with a whole-number choice', () => {
    const store = memory();
    store.setItem(
      `arcadia:quiz-draft:${quiz}`,
      JSON.stringify({ 'q#0': 1, 'q#9': 3, 'q#1': -1, 'q#2': 1.5, 'q#3': '2' }),
    );
    expect(loadDraft(store, quiz, ['q#0', 'q#1', 'q#2', 'q#3'])).toEqual({ 'q#0': 1 });
  });

  it('belong to one quiz', () => {
    const store = memory();
    saveDraft(store, quiz, { 'q#0': 2 });
    expect(loadDraft(store, '/api/assessment/learn-demo', ['q#0'])).toEqual({});
  });

  it('are forgotten once the attempt counts', () => {
    const store = memory();
    saveDraft(store, quiz, { 'q#0': 2 });
    forgetDraft(store, quiz);
    expect(store.data.size).toBe(0);
  });

  it('read as none when what was kept is not a set of answers', () => {
    const store = memory();
    for (const kept of ['not json', '[1,2]', 'null', '7']) {
      store.setItem(`arcadia:quiz-draft:${quiz}`, kept);
      expect(loadDraft(store, quiz, ['q#0']), kept).toEqual({});
    }
  });

  it('never break the quiz when the browser refuses storage', () => {
    const store = memory(true);
    expect(() => {
      saveDraft(store, quiz, { 'q#0': 1 });
      forgetDraft(store, quiz);
    }).not.toThrow();
    expect(loadDraft(store, quiz, ['q#0'])).toEqual({});
  });
});
