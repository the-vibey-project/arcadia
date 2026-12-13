// The email side of the site's settings, for the composition roots that send email: the design
// system in the site's brand, and how the day's email budget is split between sign-in links,
// the contact form and the daily emails. Kept out of lib/site.ts so pages that only need the
// site's name never pull the email code into their bundle.
import { emailBudget } from '@arcadia/domain';
import { brandOf, EmailKit } from '@arcadia/application';
import { SITE } from './site';

export const emailKit = new EmailKit(brandOf(SITE));
export const EMAIL_BUDGET = emailBudget(SITE.email.dailyBudget);
