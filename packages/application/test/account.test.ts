import { describe, expect, it } from 'vitest';
import { instant, type Completion } from '@arcadia/domain';
import { SendSignInLink, SyncProgress } from '../src';
import type {
  EmailMessage,
  EmailSenderInterface,
  ProgressStoreInterface,
} from '../src/interfaces/account-ports.interface';

class MemoryStore implements ProgressStoreInterface {
  readonly rows = new Map<string, Completion[]>();
  adds = 0;

  list(userId: string): Promise<Completion[]> {
    return Promise.resolve(this.rows.get(userId) ?? []);
  }

  add(userId: string, completions: readonly Completion[]): Promise<string[]> {
    this.adds += 1;
    const kept = new Map((this.rows.get(userId) ?? []).map((c) => [c.lessonId, c]));
    const added: string[] = [];
    for (const c of completions) {
      if (kept.has(c.lessonId)) continue;
      kept.set(c.lessonId, c);
      added.push(c.lessonId);
    }
    this.rows.set(userId, [...kept.values()]);
    return Promise.resolve(added);
  }
}

const clock = { now: () => instant('2026-12-10T12:00:00Z') };

describe('SyncProgress', () => {
  it('stores claims only for lessons that exist, so made-up ids cost no writes', async () => {
    const store = new MemoryStore();
    const sync = new SyncProgress(store, clock, undefined, (id) => id === 'b/c/real');
    const { record } = await sync.record('u1', [
      { lessonId: 'b/c/real', completedAt: '2026-12-09T00:00:00Z' },
      { lessonId: 'b/c/made-up', completedAt: '2026-12-09T00:00:00Z' },
    ]);
    expect(record.map((c) => c.lessonId)).toEqual(['b/c/real']);
    await sync.record('u1', [{ lessonId: 'x/y/z', completedAt: '2026-12-09T00:00:00Z' }]);
    expect(store.adds).toBe(1);
    const again = await sync.record('u1', [
      { lessonId: 'b/c/real', completedAt: '2026-12-09T00:00:00Z' },
    ]);
    expect(again.added).toBe(0);
  });

  it('stores what the policy accepts and answers with the whole record', async () => {
    const store = new MemoryStore();
    store.rows.set('u1', [{ lessonId: 'b/c/old', completedAt: instant('2026-12-01T00:00:00Z') }]);
    const sync = new SyncProgress(store, clock);
    const { record } = await sync.record('u1', [
      { lessonId: 'b/c/new', completedAt: '2026-12-09T00:00:00Z' },
      { lessonId: 'not a lesson', completedAt: '2026-12-09T00:00:00Z' },
      { lessonId: 'b/c/later', completedAt: '2030-01-01T00:00:00Z' },
    ]);
    expect(record.map((c) => [c.lessonId, c.completedAt])).toEqual([
      ['b/c/old', '2026-12-01T00:00:00.000Z'],
      ['b/c/new', '2026-12-09T00:00:00.000Z'],
      ['b/c/later', '2026-12-10T12:00:00.000Z'],
    ]);
    expect(await sync.list('u2')).toEqual([]);
  });

  it('writes nothing when no claim survives the policy', async () => {
    const store = new MemoryStore();
    const { record } = await new SyncProgress(store, clock).record('u1', [
      { lessonId: 'b/c/l', completedAt: 'never' },
    ]);
    expect(record).toEqual([]);
    expect(store.adds).toBe(0);
  });
});

describe('SendSignInLink', () => {
  it('sends a short message with the link in both parts, escaped in the HTML', async () => {
    const sent: EmailMessage[] = [];
    const sender: EmailSenderInterface = {
      send: (m) => {
        sent.push(m);
        return Promise.resolve();
      },
    };
    const url = 'https://learn.example/api/auth/magic-link/verify?token=t&callbackURL=%2F"><x>\'';
    await new SendSignInLink(sender).run({ email: 'a@example.com', url });
    const [message] = sent;
    expect(message?.to).toBe('a@example.com');
    expect(message?.subject).toBe('Your sign-in link for Arcadia');
    expect(message?.text).toContain(url);
    expect(message?.text).toContain('expires in 10 minutes');
    expect(message?.html).toContain('token=t&amp;callbackURL=%2F&quot;&gt;&lt;x&gt;&#39;');
    expect(message?.html).not.toContain('<x>');
  });

  it('is a whole document that says who sent it and why', async () => {
    const sent: EmailMessage[] = [];
    await new SendSignInLink({
      send: (m) => {
        sent.push(m);
        return Promise.resolve();
      },
    }).run({
      email: 'a@example.com',
      url: 'https://learn.example/api/auth/magic-link/verify?token=t',
    });
    const [message] = sent;
    expect(message?.html.startsWith('<!doctype html>\n<html lang="en">')).toBe(true);
    expect(message?.html.trimEnd().endsWith('</html>')).toBe(true);
    expect(message?.html).toContain('<title>Your sign-in link for Arcadia</title>');
    expect(message?.html).toMatch(/<a href="https:\/\/learn\.example"[^>]*>learn\.example<\/a>/);
    expect(message?.html).toContain('Welcome back.</h1>');
    expect(message?.html).toContain(
      '<a href="https://learn.example/api/auth/magic-link/verify?token=t" style="display:inline-block',
    );
    expect(message?.html).toContain('Sign in to Arcadia&nbsp;&rarr;');
    for (const part of [message?.html, message?.text]) {
      expect(part).toContain('this address was entered to sign in at learn.example');
    }
    expect(message?.text).toContain('Arcadia · https://learn.example');
  });
});
