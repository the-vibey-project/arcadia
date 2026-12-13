import { describe, expect, it } from 'vitest';
import { DEFAULT_SITE_CONFIG } from '@arcadia/domain';
import { faviconSvg, themeCss } from '../scripts/theme';

const theme = {
  accents: ['#111111', '#222222', '#333333'],
  accentsLight: ['#aaaaaa', '#bbbbbb', '#cccccc'],
} as const;

describe('theme', () => {
  it('writes the dark accents by default and the light ones for a light system', () => {
    const css = themeCss(theme);
    expect(css).toContain(':root {\n  --accent-1: #111111;\n  --accent-2: #222222;');
    expect(css).toContain(
      '@media (prefers-color-scheme: light) {\n  :root {\n    --accent-1: #aaaaaa;',
    );
    expect(css).toContain('--accent-3: #cccccc;');
  });

  it("draws the favicon in the site's accents", () => {
    const svg = faviconSvg(theme);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('stop-color="#111111"');
    expect(svg).toContain('stop-color="#333333"');
    expect(faviconSvg(DEFAULT_SITE_CONFIG.theme)).toContain('#f5b552');
  });
});
