// The site's settings, from arcadia.config.ts at the repository root, resolved over the
// defaults. Imported at build time, so prerendered pages and the Worker agree on every value;
// the content build (scripts/build-content.ts) checks the file strictly before anything uses it.
import { resolveSiteConfig, type SiteConfig } from '@arcadia/domain';
import input from '../../../arcadia.config';

export const SITE: SiteConfig = resolveSiteConfig(input);

/** The site's name, as learners see it: in passkey prompts and in the sign-in email's sender. */
export const SITE_NAME = SITE.name;

/** Where the live site is: canonicals, the sitemap and the preview banner point here. */
export const SITE_ORIGIN = SITE.origin;
export const PRODUCTION_HOST = new URL(SITE.origin).host;
