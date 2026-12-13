// The site's contact form. A message is checked before anything leaves the Worker, so junk
// never costs a Turnstile request or one of Brevo's 300 free daily emails; then Cloudflare
// says whether a person sent it; then it counts against the day's cap; then it goes to the
// site's private inbox with reply-to set to the visitor. The visitor's text is escaped in the HTML part and kept off the subject line.
import type { EmailSenderInterface } from './interfaces/account-ports.interface';
import { EmailKit } from './email/email-kit';
import type { EmailKitInterface } from './email/interfaces/email-kit.interface';
import type { ClockInterface } from './interfaces/import-ports.interface';
import type {
  CaptchaInterface,
  ContactQuotaInterface,
  ContactInput,
  ContactResult,
} from './interfaces/contact-ports.interface';

export type {
  CaptchaInterface,
  ContactInput,
  ContactResult,
} from './interfaces/contact-ports.interface';

export const CONTACT_TOPICS = {
  question: 'Question',
  billing: 'Billing or refund',
  privacy: 'Privacy request',
  problem: "Something's wrong",
} as const;
export type ContactTopic = keyof typeof CONTACT_TOPICS;
export const MAX_CONTACT_MESSAGE = 5000;
export const MAX_CONTACT_NAME = 100;
/**
 * Messages sent a day, at most. Turnstile stops cheap bots, not a person or a paid solver; this
 * keeps the form from using up Brevo's 300 free emails a day, which sign-in links need too.
 */
export const MAX_CONTACT_PER_DAY = 40;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isTopic = (topic: string): topic is ContactTopic => Object.hasOwn(CONTACT_TOPICS, topic);
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
export class SendContactMessage {
  constructor(
    private readonly captcha: CaptchaInterface,
    private readonly quota: ContactQuotaInterface,
    private readonly clock: ClockInterface,
    private readonly sender: EmailSenderInterface,
    /** The site's private inbox (the CONTACT_TO secret). */
    private readonly to: string,
    /** Hears why a message could not be sent: the visitor only sees "try again". */
    private readonly report: (error: unknown) => void = () => undefined,
    /** The email design system, in the site's brand; its name starts the subject. */
    private readonly kit: EmailKitInterface = new EmailKit(),
    /** Messages a day, at most: this form's share of the site's email budget. */
    private readonly perDay: number = MAX_CONTACT_PER_DAY,
  ) {}

  async run(input: ContactInput): Promise<ContactResult> {
    const name = oneLine(input.name);
    const email = input.email.trim();
    const message = input.message.trim();
    const problem = this.problem(name, email, input.topic, message, input.token);
    if (problem) return { status: 'invalid', problem };
    const topic = CONTACT_TOPICS[input.topic as ContactTopic];
    try {
      if (!(await this.captcha.verify(input.token, input.ip))) return { status: 'bot' };
      // Counted only once a person sent a sound message, so junk and bots use none of it.
      if (!(await this.quota.take(this.clock.today(), this.perDay))) {
        return { status: 'full' };
      }
      await this.sender.send({
        to: this.to,
        replyTo: email,
        subject: `${this.kit.siteName}: ${topic} from ${name}`,
        text: `From: ${name} <${email}>\nTopic: ${topic}\n\n${message}`,
        html: this.kit.page({
          title: `${topic} from ${name}`,
          preheader: message.slice(0, 120),
          kicker: 'Contact form',
          body: [
            this.kit.eyebrow('New message'),
            this.kit.heading(`${name} wrote.`),
            this.kit.chips([{ text: email }, { text: topic, accent: true }]),
            this.kit.quote(message),
            this.kit.button(`Reply to ${name.replace(/ .*/, '')}`, `mailto:${email}`),
          ].join('\n'),
          footer: this.kit.footer([
            'Sent from the contact form. Reply goes straight to the sender.',
          ]),
        }),
      });
    } catch (error) {
      this.report(error);
      return { status: 'unavailable' };
    }
    return { status: 'sent' };
  }

  private problem(
    name: string,
    email: string,
    topic: string,
    message: string,
    token: string,
  ): string | undefined {
    if (!name || name.length > MAX_CONTACT_NAME) return 'Please give your name.';
    if (email.length > 254 || !EMAIL.test(email))
      return 'Please give an email address we can reply to.';
    if (!isTopic(topic)) return 'Please choose what your message is about.';
    if (!message) return 'Please write a message.';
    if (message.length > MAX_CONTACT_MESSAGE) {
      return `Please keep your message to ${MAX_CONTACT_MESSAGE.toLocaleString('en-US')} characters or fewer.`;
    }
    if (!token) return 'Please complete the check that you are not a robot.';
    return undefined;
  }
}
