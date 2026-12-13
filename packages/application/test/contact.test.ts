import { describe, expect, it } from 'vitest';
import { isoDate, type IsoDate } from '@arcadia/domain';
import { MAX_CONTACT_PER_DAY, SendContactMessage, type ContactInput } from '../src/contact';
import { DEFAULT_BRAND, EmailKit } from '../src/email/email-kit';
import type {
  CaptchaInterface,
  ContactQuotaInterface,
} from '../src/interfaces/contact-ports.interface';
import type { EmailMessage, EmailSenderInterface } from '../src/interfaces/account-ports.interface';

class FakeCaptcha implements CaptchaInterface {
  readonly asked: { token: string; ip: string | null }[] = [];
  constructor(private readonly answer: boolean | Error = true) {}
  async verify(token: string, ip: string | null): Promise<boolean> {
    this.asked.push({ token, ip });
    if (this.answer instanceof Error) return Promise.reject(this.answer);
    return Promise.resolve(this.answer);
  }
}

class FakeSender implements EmailSenderInterface {
  readonly sent: EmailMessage[] = [];
  constructor(private readonly fails = false) {}
  async send(message: EmailMessage): Promise<void> {
    if (this.fails) return Promise.reject(new Error('Brevo down'));
    this.sent.push(message);
    return Promise.resolve();
  }
}

/** Counts messages per day like the D1 table does; `fails` stands in for D1 being down. */
class FakeQuota implements ContactQuotaInterface {
  readonly counts = new Map<IsoDate, number>();
  constructor(private readonly fails = false) {}
  async take(day: IsoDate, limit: number): Promise<boolean> {
    if (this.fails) return Promise.reject(new Error('D1 down'));
    const sent = this.counts.get(day) ?? 0;
    if (sent >= limit) return Promise.resolve(false);
    this.counts.set(day, sent + 1);
    return Promise.resolve(true);
  }
}

const TODAY = isoDate('2026-12-11');
const clock = { today: () => TODAY };
const TO = 'inbox@example.org';
const input = (over: Partial<ContactInput> = {}): ContactInput => ({
  name: ' Ann ',
  email: ' ann@example.com ',
  topic: 'billing',
  message: 'Please refund my yearly plan.',
  token: 'tok',
  ip: '203.0.113.9',
  ...over,
});
const setup = (
  captcha = new FakeCaptcha(),
  sender = new FakeSender(),
  quota = new FakeQuota(),
  report: (error: unknown) => void = () => undefined,
) => ({
  captcha,
  sender,
  quota,
  contact: new SendContactMessage(captcha, quota, clock, sender, TO, report),
});

describe('SendContactMessage', () => {
  it("sends a sound message to the site's address, replying to the sender", async () => {
    const { contact, sender, captcha } = setup();
    expect(await contact.run(input())).toEqual({ status: 'sent' });
    expect(captcha.asked).toEqual([{ token: 'tok', ip: '203.0.113.9' }]);
    const [mail] = sender.sent;
    expect(mail?.to).toBe(TO);
    expect(mail?.replyTo).toBe('ann@example.com');
    expect(mail?.subject).toBe('Arcadia: Billing or refund from Ann');
    for (const part of ['Ann', 'ann@example.com', 'Billing or refund', 'refund my yearly plan']) {
      expect(mail?.text).toContain(part);
      expect(mail?.html).toContain(part);
    }
    expect(mail?.html.startsWith('<!doctype html>')).toBe(true);
    expect(mail?.html).toContain('Ann wrote.</h1>');
    expect(mail?.html).toContain('<a href="mailto:ann@example.com" style=');
    expect(mail?.html).toContain('Reply to Ann&nbsp;&rarr;');
  });

  it('keeps the subject on one line', async () => {
    const { contact, sender } = setup();
    await contact.run(input({ name: 'Ann\nBcc: x@evil.test' }));
    expect(sender.sent[0]?.subject).toBe('Arcadia: Billing or refund from Ann Bcc: x@evil.test');
  });

  it('escapes HTML in the message', async () => {
    const { contact, sender } = setup();
    await contact.run(input({ message: '<script>alert("x")</script> & more' }));
    expect(sender.sent[0]?.html).toContain(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; more',
    );
    expect(sender.sent[0]?.html).not.toContain('<script>');
  });

  it('refuses junk before asking Cloudflare', async () => {
    const { contact, captcha, sender } = setup();
    const junk: Partial<ContactInput>[] = [
      { name: '  ' },
      { name: 'x'.repeat(101) },
      { email: 'ann' },
      { email: 'ann@' },
      { email: 'ann@example.com\nbcc@evil.test' },
      { topic: 'sales' },
      { message: ' ' },
      { message: 'x'.repeat(5001) },
      { token: '' },
    ];
    for (const over of junk) {
      expect(await contact.run(input(over)), JSON.stringify(over)).toMatchObject({
        status: 'invalid',
      });
    }
    expect(captcha.asked).toEqual([]);
    expect(sender.sent).toEqual([]);
  });

  it('accepts a message of exactly 5,000 characters', async () => {
    const { contact } = setup();
    expect(await contact.run(input({ message: 'x'.repeat(5000) }))).toEqual({ status: 'sent' });
  });

  it('refuses a bot', async () => {
    const { contact, sender } = setup(new FakeCaptcha(false));
    expect(await contact.run(input())).toEqual({ status: 'bot' });
    expect(sender.sent).toEqual([]);
  });

  it('reports why it was unavailable, so a broken key is not silent', async () => {
    const reasons: unknown[] = [];
    const { contact } = setup(new FakeCaptcha(), new FakeSender(true), new FakeQuota(), (e) =>
      reasons.push(e),
    );
    expect(await contact.run(input())).toEqual({ status: 'unavailable' });
    expect(String(reasons[0])).toContain('Brevo down');
  });

  it('is unavailable when Cloudflare or Brevo cannot be reached', async () => {
    const down = setup(new FakeCaptcha(new Error('siteverify down')));
    expect(await down.contact.run(input())).toEqual({ status: 'unavailable' });
    expect(down.sender.sent).toEqual([]);
    const brevo = setup(new FakeCaptcha(), new FakeSender(true));
    expect(await brevo.contact.run(input())).toEqual({ status: 'unavailable' });
  });

  it('sends at most 40 messages a day, then asks the visitor to try tomorrow', async () => {
    const { contact, sender, quota } = setup();
    expect(MAX_CONTACT_PER_DAY).toBe(40);
    for (let i = 0; i < MAX_CONTACT_PER_DAY; i++) {
      expect(await contact.run(input())).toEqual({ status: 'sent' });
    }
    expect(await contact.run(input())).toEqual({ status: 'full' });
    expect(sender.sent).toHaveLength(MAX_CONTACT_PER_DAY);
    expect(quota.counts.get(TODAY)).toBe(MAX_CONTACT_PER_DAY);
  });

  it("signs the subject with the site's name and keeps to the site's daily share", async () => {
    const sender = new FakeSender();
    const quota = new FakeQuota();
    const contact = new SendContactMessage(
      new FakeCaptcha(),
      quota,
      clock,
      sender,
      TO,
      () => undefined,
      new EmailKit({ ...DEFAULT_BRAND, name: 'Olympus' }),
      1,
    );
    expect(await contact.run(input())).toEqual({ status: 'sent' });
    expect(await contact.run(input())).toEqual({ status: 'full' });
    expect(sender.sent[0]?.subject).toMatch(/^Olympus: /);
  });

  it("junk and bots use none of the day's allowance", async () => {
    const junk = setup();
    await junk.contact.run(input({ email: 'ann' }));
    const bot = setup(new FakeCaptcha(false));
    await bot.contact.run(input());
    expect([junk.quota.counts.size, bot.quota.counts.size]).toEqual([0, 0]);
  });

  it('is unavailable, and says why, when the count cannot be kept', async () => {
    const reasons: unknown[] = [];
    const { contact, sender } = setup(
      new FakeCaptcha(),
      new FakeSender(),
      new FakeQuota(true),
      (e) => reasons.push(e),
    );
    expect(await contact.run(input())).toEqual({ status: 'unavailable' });
    expect(sender.sent).toEqual([]);
    expect(String(reasons[0])).toContain('D1 down');
  });

  it('needs no reporter: an outage is still unavailable without one', async () => {
    const contact = new SendContactMessage(
      new FakeCaptcha(),
      new FakeQuota(),
      clock,
      new FakeSender(true),
      TO,
    );
    expect(await contact.run(input())).toEqual({ status: 'unavailable' });
  });
});
