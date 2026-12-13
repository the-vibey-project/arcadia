// The site's colours, from arcadia.config.ts (theme.accents, theme.accentsLight), as build
// output: the CSS custom properties app/globals.css imports, and the favicon. Pure functions,
// written to disk by scripts/build-content.ts.
import type { SiteConfig } from '@arcadia/domain';

type Theme = SiteConfig['theme'];

const vars = (accents: Theme['accents']) =>
  accents.map((hex, i) => `    --accent-${String(i + 1)}: ${hex};`).join('\n');

/** The three accents, dark by default and light where the reader's system asks for it. */
export function themeCss(theme: Theme): string {
  return [
    '/* Written by scripts/build-content.ts from arcadia.config.ts (theme). Do not edit. */',
    ':root {',
    vars(theme.accents).replace(/^ {2}/gm, ''),
    '}',
    '',
    '@media (prefers-color-scheme: light) {',
    '  :root {',
    vars(theme.accentsLight),
    '  }',
    '}',
    '',
  ].join('\n');
}

/** The tab icon: a planet with a plain's arc across it, in the site's accents. */
export function faviconSvg(theme: Theme): string {
  const [a, b, c] = theme.accents;
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>`,
    '<rect width="64" height="64" rx="16" fill="#0a0b14"/>',
    '<circle cx="32" cy="32" r="17" fill="url(#g)"/>',
    `<path d="M9 38c12-7 34-7 46 0" fill="none" stroke="${a}" stroke-width="4" stroke-linecap="round"/>`,
    '</svg>',
    '',
  ].join('');
}
