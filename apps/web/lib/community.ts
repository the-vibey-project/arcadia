// Where learners meet the author and each other, if the site has such a place: `community` in
// arcadia.config.ts. Linked from the contact page, the pricing page and the footer, and named on
// the privacy page as a separate service. Without it, none of those mention one.
import { SITE } from './site';

export const COMMUNITY: { readonly name: string; readonly href: string } | undefined =
  SITE.community;
