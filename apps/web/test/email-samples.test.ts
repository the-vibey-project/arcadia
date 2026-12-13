import { describe, expect, it } from 'vitest';
import type { EmailMessage } from '@arcadia/application';
import { sendSamples } from '../scripts/email-samples';

const collect = () => {
  const sent: EmailMessage[] = [];
  return {
    sent,
    sender: {
      send: (m: EmailMessage) => {
        sent.push(m);
        return Promise.resolve();
      },
    },
  };
};

describe('sendSamples', () => {
  it('sends each of the five emails once, to the address given, marked as a sample', async () => {
    const { sent, sender } = collect();
    const subjects = await sendSamples(sender, 'me@example.com', 'https://preview.example.com');
    expect(subjects).toEqual(sent.map((m) => m.subject));
    expect(subjects).toEqual([
      '[Sample] Your sign-in link for Arcadia',
      '[Sample] 12 cards are due for review today',
      '[Sample] Workers AI neurons at 82% of the free limit',
      '[Sample] Free-plan usage, week to 2026-12-13: still $0',
      '[Sample] Arcadia: Billing or refund from Sam Rivera',
    ]);
    for (const m of sent) {
      expect(m.to).toBe('me@example.com');
      expect(m.html.startsWith('<!doctype html>')).toBe(true);
      expect(m.text.length).toBeGreaterThan(0);
    }
  });

  it('links to the site given, and keeps the daily email’s unsubscribe headers', async () => {
    const { sent, sender } = collect();
    await sendSamples(sender, 'me@example.com', 'https://preview.example.com');
    const daily = sent[1];
    expect(daily?.html).toContain('href="https://preview.example.com/review"');
    expect(daily?.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(daily?.headers?.['List-Unsubscribe']).toBe(
      '<https://preview.example.com/api/email/unsubscribe?t=sample>',
    );
    expect(sent[4]?.replyTo).toBe('sam@example.com');
  });

  it('refuses an address that is not one, sending nothing', async () => {
    const { sent, sender } = collect();
    await expect(sendSamples(sender, 'not an address', 'https://x.test')).rejects.toThrow(
      'not an email address',
    );
    expect(sent).toHaveLength(0);
  });

  it('stops at the first email that fails, saying which', async () => {
    const failing = {
      send: () => Promise.reject(new Error('Brevo refused the email (401)')),
    };
    await expect(sendSamples(failing, 'me@example.com', 'https://x.test')).rejects.toThrow(
      'sign-in: Brevo refused the email (401)',
    );
  });
});
