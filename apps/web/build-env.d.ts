/// <reference types="vite/client" />
/** True only in the preview site's build (see `define` in vite.config.ts). */
declare const __PREVIEW_BUILD__: boolean;
/** storage.privateFiles from arcadia.config.ts (see `define` in vite.config.ts). */
declare const __PRIVATE_FILES__: 'worker' | 'r2';
/** The Web Analytics token; empty except in a production build with the GitHub variable set. */
declare const __WEB_ANALYTICS_TOKEN__: string;
