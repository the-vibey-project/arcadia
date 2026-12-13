import { describe, expect, it } from 'vitest';
import { DAILY_EMAIL_CAP } from '@arcadia/domain';
import { isoDate, type IsoDate } from '@arcadia/domain';
import {
  RationedSignInLink,
  SIGN_IN_LINKS_PER_ADDRESS,
  SIGN_IN_LINKS_PER_DAY,
  SIGN_IN_LINKS_PER_NETWORK,
  SignInLinkLimitError,
  type SignInLinkQuotaInterface,
  type SignInLinkRequest,
  type SendSignInLinkInterface,
} from '../src';

class Quota implements SignInLinkQuotaInterface {
  calls: { day: IsoDate; keys: { key: string; limit: number }[] }[] = [];
  constructor(private readonly answer = true) {}
  take(day: IsoDate, keys: readonly { key: string; limit: number }[]): Promise<boolean> {
    this.calls.push({ day, keys: [...keys] });
    return Promise.resolve(this.answer);
  }
}

class Sender implements SendSignInLinkInterface {
  sent: SignInLinkRequest[] = [];
  run(request: SignInLinkRequest): Promise<void> {
    this.sent.push(request);
    return Promise.resolve();
  }
}

const clock = { today: () => isoDate('2026-12-12') };
const hash = (text: string) => Promise.resolve(`h(${text})`);

describe('RationedSignInLink', () => {
  it('counts the day, the address (hashed, case-folded) and the network, then sends', async () => {
    const quota = new Quota();
    const sender = new Sender();
    await new RationedSignInLink(sender, quota, clock, hash).run({
      email: ' Me@Example.com',
      url: 'https://x/link',
      network: '203.0.113.9',
    });
    expect(sender.sent).toEqual([
      { email: ' Me@Example.com', url: 'https://x/link', network: '203.0.113.9' },
    ]);
    expect(quota.calls).toEqual([
      {
        day: '2026-12-12',
        keys: [
          { key: 'all', limit: SIGN_IN_LINKS_PER_DAY },
          { key: 'to:h(me@example.com)', limit: SIGN_IN_LINKS_PER_ADDRESS },
          { key: 'from:h(203.0.113.9)', limit: SIGN_IN_LINKS_PER_NETWORK },
        ],
      },
    ]);
  });

  it("rations the whole site to its share of the site's email budget", async () => {
    const quota = new Quota();
    await new RationedSignInLink(new Sender(), quota, clock, hash, 7).run({
      email: 'a@example.com',
      url: 'https://x/link',
    });
    expect(quota.calls[0]?.keys[0]).toEqual({ key: 'all', limit: 7 });
  });

  it('leaves the network out when the request has none', async () => {
    const quota = new Quota();
    await new RationedSignInLink(new Sender(), quota, clock, hash).run({
      email: 'a@b.co',
      url: 'u',
    });
    expect(quota.calls[0]?.keys.map((k) => k.key)).toEqual(['all', 'to:h(a@b.co)']);
  });

  it('sends nothing once a limit is reached', async () => {
    const sender = new Sender();
    const send = new RationedSignInLink(sender, new Quota(false), clock, hash).run({
      email: 'a@b.co',
      url: 'u',
    });
    await expect(send).rejects.toBeInstanceOf(SignInLinkLimitError);
    expect(sender.sent).toEqual([]);
  });

  it('keeps enough of the 300 emails a day for the contact form and the daily emails', () => {
    expect(SIGN_IN_LINKS_PER_DAY).toBe(150);
    expect(SIGN_IN_LINKS_PER_DAY + 40 + DAILY_EMAIL_CAP).toBeLessThanOrEqual(300);
    expect(SIGN_IN_LINKS_PER_ADDRESS).toBeLessThan(SIGN_IN_LINKS_PER_NETWORK);
  });
});
