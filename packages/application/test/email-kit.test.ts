import { describe, expect, it } from 'vitest';
import { isoDate, resolveSiteConfig } from '@arcadia/domain';
import { brandOf, EmailKit, weekStrip } from '../src';

const kit = new EmailKit();
const page = (body: string) =>
  kit.page({
    title: 'T <1>',
    preheader: 'P & q',
    kicker: 'Daily',
    body,
    footer: kit.footer(['Why.']),
  });

describe('EmailKit.page', () => {
  const html = page(kit.heading('Hello'));

  it('is a whole document with a title, a hidden preheader and both colour schemes', () => {
    expect(html.startsWith('<!doctype html>\n<html lang="en"')).toBe(true);
    expect(html.trimEnd().endsWith('</html>')).toBe(true);
    expect(html).toContain('<title>T &lt;1&gt;</title>');
    expect(html).toMatch(/<div style="display:none[^"]*">P &amp; q/);
    expect(html).toContain('<meta name="color-scheme" content="dark light">');
    expect(html).toContain('@media (prefers-color-scheme: light)');
    expect(html).toContain('>arc</span><span class="amber" style="color:#f5b552">adia</span>');
  });

  it("draws the site's own brand: its wordmark (escaped), its accents and its name", () => {
    const branded = new EmailKit({
      name: 'Olympus',
      wordmark: ['oly<', 'mpus'],
      accents: ['#fa0', '#00ff00', '#0000ff'],
      accentsLight: ['#111111', '#222222', '#333333'],
    });
    const out = branded.page({ title: 'T', preheader: 'P', kicker: 'K', body: '', footer: '' });
    expect(branded.siteName).toBe('Olympus');
    expect(kit.siteName).toBe('Arcadia');
    expect(out).toContain('>oly&lt;</span><span class="amber" style="color:#fa0">mpus</span>');
    expect(out).toContain('rgba(0,0,255,.22)');
    expect(out).toContain('rgba(255,170,0,.14)');
    expect(out).toContain('.amber{color:#111111!important}');
    expect(out).toContain('.codebg{background:#f3eee4!important;color:#222222!important}');
  });

  it("makes a site's brand from its settings", () => {
    const site = resolveSiteConfig({ name: 'Olympus', wordmark: ['Oly', 'mpus'] });
    expect(brandOf(site)).toEqual({
      name: 'Olympus',
      wordmark: ['Oly', 'mpus'],
      accents: site.theme.accents,
      accentsLight: site.theme.accentsLight,
    });
  });

  it('has a solid colour under every gradient, for inboxes that drop gradients', () => {
    const gradients = html.match(/background-image:linear-gradient/g) ?? [];
    expect(gradients.length).toBeGreaterThan(0);
    expect(html).toContain('bgcolor="#ff7a9c"');
  });

  it('loads nothing from elsewhere: no fonts, images or scripts that would show a reader to a third party', () => {
    expect(html).not.toMatch(/<link|<img|<script|@import|url\(/);
  });

  it('stays far under the 102 KB at which Gmail clips a message', () => {
    const busy = page(Array.from({ length: 20 }, () => kit.paragraph('x'.repeat(200))).join(''));
    expect(busy.length).toBeLessThan(60_000);
  });
});

describe('EmailKit parts', () => {
  it('escapes every text and link it is given', () => {
    const parts = [
      kit.eyebrow('<a>'),
      kit.heading('<a>'),
      kit.paragraph('<a>'),
      kit.small('<a>'),
      kit.quote('<a>'),
      kit.code('<a>'),
      kit.chips([{ text: '<a>' }]),
      kit.button('<a>', 'https://x.test/?a="b"&c'),
      kit.tiles([{ value: '<a>', label: '<a>', detail: '<a>' }]),
      kit.meter({ label: '<a>', used: '<a>', limit: '<a>', percent: 1 }),
      kit.footer(['<a>'], [{ text: '<a>', href: 'https://x.test/"' }]),
    ];
    for (const part of parts) expect(part).not.toMatch(/<a>|="b"|\/"/);
    expect(kit.button('Go', 'https://x.test/?a="b"&c')).toContain(
      'href="https://x.test/?a=&quot;b&quot;&amp;c"',
    );
  });

  it('gives the accent colour to an accent tile and chip only', () => {
    const [plain, accent] = [
      kit.tiles([{ value: '1', label: 'a' }]),
      kit.tiles([{ value: '1', label: 'a', accent: true }]),
    ];
    expect(plain).not.toContain('class="amber"');
    expect(accent).toContain('class="amber"');
    expect(kit.chips([{ text: 'a', accent: true }])).toContain('background:#f5b552');
    expect(
      kit.tiles([
        { value: '1', label: 'a' },
        { value: '2', label: 'b' },
      ]),
    ).toContain('class="tilegap"');
  });

  it('turns a meter amber from 70%, and never draws a bar past full', () => {
    const calm = kit.meter({ label: 'L', used: '1', limit: '10', percent: 22 });
    const hot = kit.meter({ label: 'L', used: '9', limit: '10', percent: 120 });
    expect(calm).toContain('width:22%');
    expect(calm).not.toContain('class="amber"');
    expect(hot).toContain('width:100%');
    expect(hot).toContain('class="amber"');
  });

  it('draws kept, frozen, today and missed days apart, with their labels', () => {
    const strip = kit.week([
      { label: 'Mon', state: 'kept' },
      { label: 'Tue', state: 'frozen' },
      { label: 'Wed', state: 'missed' },
      { label: 'Today', state: 'today' },
      { label: 'Today', state: 'todayKept' },
    ]);
    expect(strip).toContain('&#10003;');
    expect(strip).toContain('&#10052;');
    expect(strip).toContain('&#128293;');
    expect(strip).toContain('class="dotoff"');
    expect(strip).toContain('class="freeze"');
    for (const label of ['Mon', 'Tue', 'Wed', 'Today']) expect(strip).toContain(`>${label}</div>`);
  });

  it('separates sections with a rule', () => {
    expect(kit.rule()).toContain('border-top:1px solid');
  });
});

describe('weekStrip', () => {
  const saturday = isoDate('2026-12-12');

  it('marks the streak’s days kept, ending today when today counts', () => {
    expect(weekStrip(3, true, saturday)).toEqual([
      { label: 'Sun', state: 'missed' },
      { label: 'Mon', state: 'missed' },
      { label: 'Tue', state: 'missed' },
      { label: 'Wed', state: 'missed' },
      { label: 'Thu', state: 'kept' },
      { label: 'Fri', state: 'kept' },
      { label: 'Today', state: 'todayKept' },
    ]);
  });

  it('ends yesterday when today is still to do, and fills the week for a long streak', () => {
    const strip = weekStrip(40, false, saturday);
    expect(strip.slice(0, 6).every((d) => d.state === 'kept')).toBe(true);
    expect(strip[6]).toEqual({ label: 'Today', state: 'today' });
    expect(
      weekStrip(0, false, saturday)
        .slice(0, 6)
        .every((d) => d.state === 'missed'),
    ).toBe(true);
  });
});
