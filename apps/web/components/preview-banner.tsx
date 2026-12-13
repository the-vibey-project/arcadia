// A yellow strip across the top of every page on the preview site (the develop branch), the
// same as the portfolio's, so nobody mistakes preview for the live site. Decided when the site
// is built (__PREVIEW_BUILD__, from vite.config.ts), so every prerendered page carries it and
// production's build renders nothing here.
import { PRODUCTION_HOST } from '../lib/site';

export function PreviewBanner() {
  if (!__PREVIEW_BUILD__) return null;
  return (
    <div
      role="status"
      className="flex h-7 items-center justify-center gap-1 truncate bg-yellow-400 px-4 font-mono text-xs text-black"
    >
      <strong className="font-semibold">PREVIEW</strong>
      <span className="sm:hidden">
        · <code>develop</code> ·{' '}
        <a href={`https://${PRODUCTION_HOST}/`} className="underline">
          live site
        </a>
      </span>
      <span className="hidden sm:inline">
        · the <code>develop</code> branch. The live site is{' '}
        <a href={`https://${PRODUCTION_HOST}/`} className="underline">
          {PRODUCTION_HOST}
        </a>
        .
      </span>
    </div>
  );
}
