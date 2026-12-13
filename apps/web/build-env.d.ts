/** True only in the preview site's build (see `define` in vite.config.ts). */
declare const __PREVIEW_BUILD__: boolean;
/** FOUNDING_MEMBER=on at build time (see lib/flags.ts). */
declare const __FOUNDING_MEMBER__: boolean;
/** The Web Analytics token; empty except in a production build with the GitHub variable set. */
declare const __WEB_ANALYTICS_TOKEN__: string;
