import { describe, expect, it } from 'vitest';
import { EMAIL_BUDGET, emailKit } from '../lib/email-brand';
import { SITE } from '../lib/site';

describe('email-brand', () => {
  it("signs emails with the site's name and splits its daily budget three ways", () => {
    expect(emailKit.siteName).toBe(SITE.name);
    const { signInLinksPerDay, contactPerDay, dailyEmailsPerDay } = EMAIL_BUDGET;
    expect(signInLinksPerDay + contactPerDay + dailyEmailsPerDay).toBeLessThanOrEqual(
      SITE.email.dailyBudget,
    );
  });
});
