// Every email the site sends, byte for byte (docs/plan.md: email snapshot tests). Built by the
// same use cases and made-up data as `npm run email:samples`, then compared with the files in
// __snapshots__/emails/: a change to any email shows up as a diff there, and each .html opens
// in a browser as the inbox would show it. After an intended change, rerun with `-u`.
import { describe, expect, it } from 'vitest';
import type { EmailMessage } from '@arcadia/application';
import { sendSamples } from '../scripts/email-samples';

const NAMES = ['sign-in', 'daily', 'usage-alert', 'weekly-report', 'contact'] as const;

const build = async () => {
  const sent: EmailMessage[] = [];
  const sender = {
    send: (m: EmailMessage) => {
      sent.push(m);
      return Promise.resolve();
    },
  };
  await sendSamples(sender, 'learner@example.com', 'https://learn.example');
  return sent;
};

/** The plain-text part, with what an inbox shows above it: subject, reply-to and headers. */
const envelope = (m: EmailMessage) =>
  [
    `Subject: ${m.subject}`,
    ...(m.replyTo ? [`Reply-To: ${m.replyTo}`] : []),
    ...Object.entries(m.headers ?? {}).map(([name, value]) => `${name}: ${value}`),
    '',
    m.text,
  ].join('\n');

describe('email snapshots', () => {
  it('builds the same five emails every time', async () => {
    expect(await build()).toEqual(await build());
  });

  it.each(NAMES.map((name, i) => [name, i] as const))('%s', async (name, i) => {
    const message = (await build())[i];
    if (!message) throw new Error(`no ${name} email was built`);
    await expect(message.html).toMatchFileSnapshot(`./__snapshots__/emails/${name}.html`);
    await expect(envelope(message)).toMatchFileSnapshot(`./__snapshots__/emails/${name}.txt`);
  });
});
