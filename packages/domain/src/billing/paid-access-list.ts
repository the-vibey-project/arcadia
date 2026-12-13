// Who may pay and open paid content where that is restricted (the preview site: its owner
// only). Entries name a sign-in, not just a person:
//   google:<email>  a Google sign-in whose verified email is <email>
//   email:<email>   a verified email, as a sign-in link proves it
//   github:<id>     a GitHub account by its numeric id (what GitHub sign-in stores; a
//                   username can be renamed and reused, the id cannot)
// An entry it cannot read is an error, never ignored, so a typo cannot open the gate.
import type {
  AccountIdentity,
  PaidAccessListInterface,
} from './interfaces/paid-access-list.interface';

const ENTRY = /^(google|email|github):(.+)$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class PaidAccessList implements PaidAccessListInterface {
  private constructor(
    readonly restricted: boolean,
    private readonly googleEmails: ReadonlySet<string>,
    private readonly emails: ReadonlySet<string>,
    private readonly githubIds: ReadonlySet<string>,
  ) {}

  /** Everyone admitted. */
  static open(): PaidAccessList {
    return new PaidAccessList(false, new Set(), new Set(), new Set());
  }

  /** A restricted list from comma-separated entries; an empty one admits no one. */
  static parse(text: string): PaidAccessList {
    const google = new Set<string>();
    const emails = new Set<string>();
    const github = new Set<string>();
    for (const raw of text.split(',')) {
      const entry = raw.trim();
      if (entry === '') continue;
      const [, kind, value] = ENTRY.exec(entry) ?? [];
      if (kind === 'github' && value !== undefined && /^\d+$/.test(value)) github.add(value);
      else if (value !== undefined && EMAIL.test(value))
        (kind === 'google' ? google : emails).add(value.toLowerCase());
      else throw new Error(`unknown paid-access entry "${entry}"`);
    }
    return new PaidAccessList(true, google, emails, github);
  }

  admits(identity: AccountIdentity | null): boolean {
    if (!this.restricted) return true;
    if (identity === null) return false;
    const has = (providerId: string) => identity.accounts.some((a) => a.providerId === providerId);
    if (identity.accounts.some((a) => a.providerId === 'github' && this.githubIds.has(a.accountId)))
      return true;
    if (!identity.emailVerified) return false;
    const email = identity.email.toLowerCase();
    return this.emails.has(email) || (this.googleEmails.has(email) && has('google'));
  }
}
