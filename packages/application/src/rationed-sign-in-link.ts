// Sign-in links are free to ask for, and each one is an email. The site's daily email budget
// (Brevo's free plan sends 300) is shared with the contact form and the daily emails, so links are rationed
// before they are sent: a cap for the whole site, one per address (stops someone flooding a
// stranger's inbox from this domain) and one per network (stops one machine cycling through
// addresses). Addresses and networks are stored only as hashes.
import type { ClockInterface } from './interfaces/import-ports.interface';
import type {
  QuotaKey,
  SendSignInLinkInterface,
  SignInLinkQuotaInterface,
  SignInLinkRequest,
} from './interfaces/account-ports.interface';

export const SIGN_IN_LINKS_PER_DAY = 150;
export const SIGN_IN_LINKS_PER_ADDRESS = 5;
export const SIGN_IN_LINKS_PER_NETWORK = 20;

/** The request was within the rules but a daily ration is used up: answer 429, send nothing. */
export class SignInLinkLimitError extends Error {
  constructor() {
    super('too many sign-in links today');
    this.name = 'SignInLinkLimitError';
  }
}

export class RationedSignInLink implements SendSignInLinkInterface {
  constructor(
    private readonly inner: SendSignInLinkInterface,
    private readonly quota: SignInLinkQuotaInterface,
    private readonly clock: ClockInterface,
    /** A one-way hash (hex SHA-256 in production), so no raw address is kept. */
    private readonly hash: (text: string) => Promise<string>,
    /** Links a day for the whole site: its share of the site's email budget. */
    private readonly perDay: number = SIGN_IN_LINKS_PER_DAY,
  ) {}

  async run(request: SignInLinkRequest): Promise<void> {
    const keys: QuotaKey[] = [
      { key: 'all', limit: this.perDay },
      {
        key: `to:${await this.hash(request.email.trim().toLowerCase())}`,
        limit: SIGN_IN_LINKS_PER_ADDRESS,
      },
    ];
    if (request.network !== undefined) {
      keys.push({
        key: `from:${await this.hash(request.network)}`,
        limit: SIGN_IN_LINKS_PER_NETWORK,
      });
    }
    if (!(await this.quota.take(this.clock.today(), keys))) throw new SignInLinkLimitError();
    await this.inner.run(request);
  }
}
