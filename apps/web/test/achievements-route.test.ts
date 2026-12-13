import { describe, expect, it } from 'vitest';
import type { AchievementView } from '@arcadia/application';
import { achievementsRoute } from '../lib/achievements-route';

const list = [
  { id: 'first-lesson', title: 'First steps', description: 'Finish a lesson.', earned: true },
] as AchievementView[];

const deps = (userId: string | null) => {
  const asked: string[] = [];
  return {
    asked,
    deps: {
      userId: () => Promise.resolve(userId),
      describe: (id: string) => {
        asked.push(id);
        return Promise.resolve(list);
      },
    },
  };
};

const get = (method = 'GET') => new Request('https://site.example/api/achievements', { method });

describe('achievementsRoute', () => {
  it('gives a signed-in learner their achievements, never cached', async () => {
    const { deps: d, asked } = deps('u1');
    const response = await achievementsRoute(get(), d);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ achievements: list });
    expect(asked).toEqual(['u1']);
  });

  it('answers 401 for a guest and 405 for anything but GET, reading nothing', async () => {
    const guest = deps(null);
    expect((await achievementsRoute(get(), guest.deps)).status).toBe(401);
    const member = deps('u1');
    expect((await achievementsRoute(get('POST'), member.deps)).status).toBe(405);
    expect([...guest.asked, ...member.asked]).toEqual([]);
  });
});
