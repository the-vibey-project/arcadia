// The social card a shared link shows (Open Graph and Twitter): 1200×630, in the podcast cover's
// look (scripts/podcast-feed.ts): the site's dark ground, its gradient and a serif title. Drawn
// with sharp at build time, never at the edge (AGENTS.md: no edge OG rendering).
import { esc, wrap } from './podcast-feed';

export function ogCardSvg(title: string, subtitle: string): string {
  const lines = wrap(title, 26).slice(0, 3);
  const size = lines.length > 2 ? 64 : 76;
  const top = 300 - ((lines.length - 1) * size * 1.15) / 2;
  const tspans = lines
    .map(
      (line, i) =>
        `<tspan x="96" y="${String(Math.round(top + i * size * 1.15))}">${esc(line)}</tspan>`,
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="0.3"><stop offset="0" stop-color="#f5b552"/><stop offset="0.45" stop-color="#ff7a9c"/><stop offset="1" stop-color="#b3a1ff"/></linearGradient>
<radialGradient id="v" cx="0.9" cy="0.05" r="0.8"><stop offset="0" stop-color="#b3a1ff" stop-opacity="0.35"/><stop offset="1" stop-color="#b3a1ff" stop-opacity="0"/></radialGradient>
<radialGradient id="a" cx="0.05" cy="0.95" r="0.7"><stop offset="0" stop-color="#f5b552" stop-opacity="0.22"/><stop offset="1" stop-color="#f5b552" stop-opacity="0"/></radialGradient>
</defs>
<rect width="1200" height="630" fill="#0a0b14"/>
<rect width="1200" height="630" fill="url(#v)"/>
<rect width="1200" height="630" fill="url(#a)"/>
<rect x="96" y="96" width="220" height="10" rx="5" fill="url(#g)"/>
<text font-family="Fraunces, Georgia, 'Times New Roman', serif" font-weight="600" font-size="${String(size)}" fill="#eef0ff">${tspans}</text>
<text x="96" y="470" font-family="Fraunces, Georgia, 'Times New Roman', serif" font-size="30" fill="#a9aed3">${esc(subtitle)}</text>
<text x="96" y="550" font-family="Fraunces, Georgia, 'Times New Roman', serif" font-size="44" font-weight="600"><tspan fill="#eef0ff">arc</tspan><tspan fill="#f5b552">adia</tspan></text>
</svg>`;
}
