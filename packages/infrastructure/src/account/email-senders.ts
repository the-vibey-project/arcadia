// Where sign-in emails go. Brevo in preview and production (its free plan sends 300 emails a
// day): one HTTPS call, no SDK, so the Worker stays small. Locally there is no mail server, so
// the console sender prints the message to the dev server's terminal instead; the site only
// wires it up when SITE_ENV is "development", never where a real learner could be signing in.
import type { EmailMessage, EmailSenderInterface } from '@arcadia/application';

export const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

/** Who the email is from. Brevo sends only from an address or domain verified in its account. */
export interface Mailbox {
  readonly name: string;
  readonly email: string;
}

export class BrevoEmailSender implements EmailSenderInterface {
  constructor(
    private readonly apiKey: string,
    private readonly sender: Mailbox,
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  async send(message: EmailMessage): Promise<void> {
    const response = await this.fetcher(BREVO_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-key': this.apiKey,
        accept: 'application/json',
        'content-type': 'application/json',
      },
      // htmlContent is required when no Brevo template is used; textContent is the plain part.
      body: JSON.stringify({
        sender: this.sender,
        to: [{ email: message.to }],
        subject: message.subject,
        htmlContent: message.html,
        textContent: message.text,
        ...(message.replyTo ? { replyTo: { email: message.replyTo } } : {}),
        ...(message.headers ? { headers: message.headers } : {}),
      }),
    });
    if (!response.ok) {
      // Brevo's error body names the problem ({ code, message }: unverified sender, bad
      // address, account under validation); never the key.
      const detail = (await response.text()).slice(0, 300);
      throw new Error(`Brevo refused the email (${response.status}): ${detail}`);
    }
  }
}

export class ConsoleEmailSender implements EmailSenderInterface {
  constructor(
    private readonly log: (line: string) => void = (line) => {
      console.info(line);
    },
  ) {}

  send(message: EmailMessage): Promise<void> {
    const reply = message.replyTo ? `, reply to ${message.replyTo}` : '';
    this.log(`[email to ${message.to}${reply}] ${message.subject}\n${message.text}`);
    return Promise.resolve();
  }
}
