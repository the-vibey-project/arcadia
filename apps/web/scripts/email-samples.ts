// Sends one sample of each email the site sends (sign-in link, daily email, usage alert, weekly
// usage report, contact message) to one address, through Brevo, so the design
// can be checked in real inboxes: Gmail, Apple Mail and Outlook, light and dark, desktop and phone.
// Each is built by its real use case from made-up data (no learner, no database), and its subject
// starts "[Sample]". Five emails count against Brevo's 300 a day.
//   BREVO_API_KEY=… npm run email:samples -w @arcadia/web -- --to <address> [--site preview|production]
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  CheckUsage,
  SendContactMessage,
  SendDailyEmails,
  SendSignInLink,
  type EmailSenderInterface,
} from '@arcadia/application';
import {
  DailyEmailPolicy,
  instant,
  isoDate,
  StreakCalculator,
  UsagePolicy,
  type IsoDate,
  type Usage,
} from '@arcadia/domain';
import { BrevoEmailSender } from '@arcadia/infrastructure/edge';
import { PRODUCTION_HOST, SITE_NAME } from '../lib/site';
import { emailKit } from '../lib/email-brand';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** EMAIL_FROM in wrangler.jsonc, preview and production alike: verified in Brevo. */
const FROM = 'signin@example.com';
const SATURDAY = instant('2026-12-12T13:30:00.000Z');
const MONDAY = instant('2026-12-14T09:00:00.000Z');
const ZERO: Usage = { requests: 0, d1Reads: 0, d1Writes: 0, neurons: 0, r2Bytes: 0 };
/** A week of made-up usage: one meter (neurons) passes 70% on the Saturday. */
const USAGE: Record<string, Partial<Usage>> = {
  '2026-12-09': { requests: 8_412, d1Reads: 40_120, d1Writes: 210 },
  '2026-12-11': { requests: 22_027, d1Reads: 64_674, d1Writes: 373 },
  '2026-12-12': { requests: 6_745, neurons: 8_200, r2Bytes: 1_293_701_166 },
};
const meter = {
  days(from: IsoDate, to: IsoDate) {
    const days = Object.entries(USAGE)
      .filter(([day]) => day >= from && day <= to)
      .map(([day, used]) => [isoDate(day), { ...ZERO, ...used }] as const);
    return Promise.resolve(new Map(days));
  },
};
const neverSent = { lastSent: () => Promise.resolve(null), recordSent: () => Promise.resolve() };
const quiet = () => undefined;

/** Sends the five samples in order; returns their subjects. Stops at the first that fails. */
export async function sendSamples(
  sender: EmailSenderInterface,
  to: string,
  origin: string,
): Promise<string[]> {
  if (!EMAIL.test(to)) throw new Error(`${to} is not an email address`);
  const subjects: string[] = [];
  let failure: unknown = null;
  // The use cases swallow a failed send (they log it and try again next hour): this wrapper
  // remembers it, so the run can stop and say which email failed.
  const sample: EmailSenderInterface = {
    async send(message) {
      const marked = { ...message, to, subject: `[Sample] ${message.subject}` };
      try {
        await sender.send(marked);
      } catch (error) {
        failure = error;
        throw error;
      }
      subjects.push(marked.subject);
    },
  };
  const steps: [string, () => Promise<unknown>][] = [
    [
      'sign-in',
      () =>
        new SendSignInLink(sample, emailKit).run({
          email: to,
          url: `${origin}/api/auth/magic-link/verify?token=sample&callbackURL=%2F`,
        }),
    ],
    [
      'daily',
      () =>
        new SendDailyEmails(
          {
            zones: () => Promise.resolve(['America/New_York']),
            sentOn: () => Promise.resolve(0),
            reserve: () => Promise.resolve(),
            markSent: () => Promise.resolve(),
            setDailyEmail: () => Promise.resolve(),
            dailyEmail: () => Promise.resolve(true),
            candidates: () =>
              Promise.resolve([
                {
                  userId: 'sample',
                  email: to,
                  timeZone: 'America/New_York',
                  today: isoDate('2026-12-12'),
                  streakDays: ['06', '07', '08', '09', '10', '11'].map((d) =>
                    isoDate(`2026-12-${d}`),
                  ),
                  lastActiveDay: isoDate('2026-12-11'),
                  cardsDue: 12,
                },
              ]),
          },
          sample,
          { now: () => SATURDAY, localDay: () => isoDate('2026-12-12'), localHour: () => 8 },
          {
            origin,
            unsubscribe: () => Promise.resolve(`${origin}/api/email/unsubscribe?t=sample`),
          },
          quiet,
          new DailyEmailPolicy(),
          new StreakCalculator(),
          emailKit,
        ).run(),
    ],
    [
      'usage alert',
      () =>
        new CheckUsage(
          meter,
          neverSent,
          sample,
          { now: () => SATURDAY },
          { to },
          quiet,
          new UsagePolicy(),
          emailKit,
        ).run(),
    ],
    [
      'weekly report',
      () =>
        new CheckUsage(
          meter,
          neverSent,
          sample,
          { now: () => MONDAY },
          { to },
          quiet,
          new UsagePolicy(),
          emailKit,
        ).run(),
    ],
    [
      'contact',
      () =>
        new SendContactMessage(
          { verify: () => Promise.resolve(true) },
          { take: () => Promise.resolve(true) },
          { today: () => isoDate('2026-12-12') },
          sample,
          to,
          quiet,
          emailKit,
        ).run({
          name: 'Sam Rivera',
          email: 'sam@example.com',
          topic: 'billing',
          message:
            'Hi there, I bought the annual plan yesterday but the receipt shows the monthly price. Could you check it for me? Thanks for the courses, they’re great.',
          token: 'sample',
          ip: '192.0.2.1',
        }),
    ],
  ];
  for (const [name, run] of steps) {
    failure = null;
    try {
      await run();
    } catch (error) {
      failure ??= error;
    }
    if (failure !== null) {
      throw new Error(
        `${name}: ${failure instanceof Error ? failure.message : JSON.stringify(failure)}`,
      );
    }
  }
  return subjects;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { to: { type: 'string' }, site: { type: 'string', default: 'preview' } },
  });
  const key = process.env.BREVO_API_KEY;
  if (!key) throw new Error('Set BREVO_API_KEY in this shell first (it is never printed).');
  if (values.site !== 'preview' && values.site !== 'production') {
    throw new Error('--site is preview or production');
  }
  const origin = `https://${values.site === 'preview' ? 'preview.' : ''}${PRODUCTION_HOST}`;
  const sender = new BrevoEmailSender(key, {
    name: SITE_NAME,
    email: FROM,
  });
  const subjects = await sendSamples(sender, values.to ?? '', origin);
  console.log(`Sent ${String(subjects.length)} samples to ${values.to ?? ''}:`);
  for (const subject of subjects) console.log(`  ${subject}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
