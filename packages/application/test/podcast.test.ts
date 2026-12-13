import { describe, expect, it } from 'vitest';
import { isoDate, type Entitlement } from '@arcadia/domain';
import { PodcastAccess } from '../src';

const LIFETIME: Entitlement = { plan: 'founding_lifetime', activeThrough: null };
const LAPSED: Entitlement = { plan: 'pro_monthly', activeThrough: isoDate('2026-12-11') };

const setup = (opts: { version?: number; entitlement?: Entitlement | null } = {}) => {
  const issued: [string, number][] = [];
  const bumped: string[] = [];
  const access = new PodcastAccess(
    {
      issue: (userId, version) => {
        issued.push([userId, version]);
        return Promise.resolve(`t-${userId}-${String(version)}`);
      },
      read: (token) => {
        const m = /^t-(\w+)-(\d+)$/.exec(token);
        return Promise.resolve(m ? { userId: m[1] ?? '', version: Number(m[2]) } : null);
      },
    },
    {
      version: () => Promise.resolve(opts.version ?? 0),
      bump: (userId) => {
        bumped.push(userId);
        return Promise.resolve();
      },
    },
    {
      entitlement: () =>
        Promise.resolve(opts.entitlement === undefined ? LIFETIME : opts.entitlement),
    },
    { today: () => isoDate('2026-12-12') },
  );
  return { access, issued, bumped };
};

describe('PodcastAccess.check', () => {
  it('knows nothing of a token it cannot read', async () => {
    expect(await setup().access.check('junk')).toEqual({ status: 'not_found' });
  });

  it('refuses a link from before the last reset', async () => {
    expect(await setup({ version: 3 }).access.check('t-u1-2')).toEqual({ status: 'forbidden' });
  });

  it('refuses a learner with no Pro, or whose Pro has lapsed', async () => {
    expect(await setup({ entitlement: null }).access.check('t-u1-0')).toEqual({
      status: 'forbidden',
    });
    expect(await setup({ entitlement: LAPSED }).access.check('t-u1-0')).toEqual({
      status: 'forbidden',
    });
  });

  it('admits a current link of a Pro member, with their entitlement', async () => {
    expect(await setup({ version: 2 }).access.check('t-u1-2')).toEqual({
      status: 'ok',
      userId: 'u1',
      entitlement: LIFETIME,
    });
  });
});

describe('PodcastAccess.link and reset', () => {
  it('issues no link to a learner without Pro', async () => {
    const { access, issued } = setup({ entitlement: null });
    expect(await access.link('u1')).toEqual({ pro: false, token: null });
    expect(issued).toEqual([]);
  });

  it('issues a Pro member a link at their current version', async () => {
    const { access, issued } = setup({ version: 4 });
    expect(await access.link('u1')).toEqual({ pro: true, token: 't-u1-4' });
    expect(issued).toEqual([['u1', 4]]);
  });

  it('moves the learner to a new version on reset', async () => {
    const { access, bumped } = setup();
    await access.reset('u1');
    expect(bumped).toEqual(['u1']);
  });
});
