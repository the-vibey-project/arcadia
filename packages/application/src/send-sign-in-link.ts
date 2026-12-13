// Use case: email a learner the single-use sign-in link Better Auth minted, in the email design
// system (email/email-kit.ts). The message is short (it is opened on a phone, seconds after asking), names the site so it is
// not mistaken for phishing, and says what to do if the learner did not ask for it.
import type {
  EmailSenderInterface,
  SendSignInLinkInterface,
  SignInLinkRequest,
} from './interfaces/account-ports.interface';
import { EmailKit } from './email/email-kit';
import type { EmailKitInterface } from './email/interfaces/email-kit.interface';

export const SIGN_IN_LINK_MINUTES = 10;

export class SendSignInLink implements SendSignInLinkInterface {
  constructor(
    private readonly sender: EmailSenderInterface,
    /** The email design system, in the site's brand; its name signs the email. */
    private readonly kit: EmailKitInterface = new EmailKit(),
  ) {}

  run({ email, url }: SignInLinkRequest): Promise<void> {
    const site = new URL(url);
    const subject = `Your sign-in link for ${this.kit.siteName}`;
    const expiry = `It works once and expires in ${SIGN_IN_LINK_MINUTES} minutes.`;
    const ignore =
      'If you did not ask to sign in, ignore this email: nothing happens without the link.';
    // Says who sent this and why: filters, and people, distrust sign-in mail that does not.
    const why = `You are getting this because this address was entered to sign in at ${site.host}.`;
    return this.sender.send({
      to: email,
      subject,
      text: [
        `Sign in to ${this.kit.siteName}:`,
        '',
        url,
        '',
        expiry,
        ignore,
        '',
        '--',
        `${this.kit.siteName} · ${site.origin}`,
        why,
        '',
      ].join('\n'),
      // A whole document, not a fragment: some filters score bare HTML as machine-made junk.
      html: this.kit.page({
        title: subject,
        preheader: `Your ${this.kit.siteName} sign-in link. ${expiry}`,
        kicker: 'Sign in',
        body: [
          this.kit.eyebrow('Your sign-in link'),
          this.kit.heading('Welcome back.'),
          this.kit.paragraph(
            `Tap the button to sign in to ${this.kit.siteName} on this device. Your progress, streak and grades are waiting.`,
          ),
          this.kit.button(`Sign in to ${this.kit.siteName}`, url),
          this.kit.small(`${expiry} ${ignore}`),
          this.kit.rule(),
          this.kit.small('Or paste this address into your browser:'),
          this.kit.code(url),
        ].join('\n'),
        footer: this.kit.footer(
          [why, `${this.kit.siteName} · Built from the books and the code.`],
          [{ text: site.host, href: site.origin }],
        ),
      }),
    });
  }
}
