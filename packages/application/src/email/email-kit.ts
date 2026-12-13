// The email design system (see docs/superpowers/specs/email-mockups): the site's dark
// "lab at night" palette, the amber-pink-violet gradient, serif headlines, and a light theme
// where the inbox asks for one. Built for real inboxes: table layout and inline styles, a solid
// colour under every gradient (Outlook draws none), system and Georgia fonts (nothing is loaded
// from elsewhere, so opening an email shows the reader to no third party), well under Gmail's
// 102 KB clipping limit. Text in, escaped HTML out.
import { addDays, DEFAULT_SITE_CONFIG, type IsoDate, type SiteConfig } from '@arcadia/domain';
import type {
  EmailDay,
  EmailKitInterface,
  EmailLink,
  EmailPageSpec,
  EmailTile,
} from './interfaces/email-kit.interface';

/** Who the email is from and how it looks: the site's name, wordmark and accents (SiteConfig). */
export interface EmailBrand {
  readonly name: string;
  /** The wordmark's two halves; the second is drawn in the first accent. */
  readonly wordmark: readonly [string, string];
  /** The dark theme's accents, then the light theme's (darker, for contrast). */
  readonly accents: readonly [string, string, string];
  readonly accentsLight: readonly [string, string, string];
}

export const DEFAULT_BRAND: EmailBrand = {
  name: DEFAULT_SITE_CONFIG.name,
  wordmark: DEFAULT_SITE_CONFIG.wordmark,
  accents: DEFAULT_SITE_CONFIG.theme.accents,
  accentsLight: DEFAULT_SITE_CONFIG.theme.accentsLight,
};

/** A site's brand, from its settings. */
export const brandOf = (site: SiteConfig): EmailBrand => ({
  name: site.name,
  wordmark: site.wordmark,
  accents: site.theme.accents,
  accentsLight: site.theme.accentsLight,
});

const palette = (brand: EmailBrand) =>
  ({
    bg: '#0a0b14',
    surface: '#12142a',
    surface2: '#1a1d3a',
    line: '#2a2e57',
    ink: '#eef0ff',
    muted: '#a9aed3',
    faint: '#7e84ad',
    faith: brand.accents[0],
    pink: '#ff7a9c',
    bridge: brand.accents[2],
    code: brand.accents[1],
    onAccent: '#12101c',
  }) as const;
type Palette = ReturnType<typeof palette>;

/** `#rrggbb` (or `#rgb`) as `r,g,b`, for the translucent glows behind the card. */
const rgb = (hex: string): string => {
  const h = hex.slice(1);
  const full = h.length === 3 ? h.replace(/./g, (c) => c + c) : h;
  return [0, 2, 4].map((i) => String(parseInt(full.slice(i, i + 2), 16))).join(',');
};

const SERIF = `Fraunces,Georgia,'Times New Roman',serif`;
const SANS = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const MONO = `ui-monospace,SFMono-Regular,Menlo,Consolas,monospace`;

/** The footer of every email to the site owner: notices carry counts, never a learner or their work. */
export const OWNER_ONLY = 'For the site owner only. It names no learner and no work.';

/** Plain text (or a URL) made safe for HTML text and attribute values. */
export const esc = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const style = (C: Palette, light: EmailBrand['accentsLight']) => `
  body{margin:0;padding:0;background:${C.bg};}
  a{color:${C.bridge};}
  @media (max-width:620px){.wrap{width:100%!important}.pad{padding:28px 22px!important}.h1{font-size:30px!important;line-height:36px!important}.tile{display:block!important;width:auto!important;margin-bottom:10px!important}.tilegap{display:none!important}}
  @media (prefers-color-scheme: light){
    body,.bg{background:#fbf8f2!important}.card{background:#ffffff!important;border-color:#e2dbcc!important}
    .tilebg{background:#f3eee4!important}.ink{color:#1b1a24!important}.muted{color:#55525f!important}.faint{color:#6f6c7c!important}
    .eyebrow{color:${light[2]}!important}.amber{color:${light[0]}!important}.line{border-color:#e2dbcc!important}
    .codebg{background:#f3eee4!important;color:${light[1]}!important}.dotoff{background:#e2dbcc!important}
    .freeze{background:#e3f6f3!important;color:${light[1]}!important;border-color:${light[1]}!important}.glow{background-image:none!important}
  }`;

export class EmailKit implements EmailKitInterface {
  readonly #brand: EmailBrand;
  readonly #c: Palette;

  constructor(brand: EmailBrand = DEFAULT_BRAND) {
    this.#brand = brand;
    this.#c = palette(brand);
  }

  /** The site's name, for subjects and plain-text signatures. */
  get siteName(): string {
    return this.#brand.name;
  }

  page({ title, preheader, kicker, body, footer }: EmailPageSpec): string {
    return [
      '<!doctype html>',
      '<html lang="en">',
      '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
      '<meta name="x-apple-disable-message-reformatting">',
      '<meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light">',
      `<title>${esc(title)}</title><style>${style(this.#c, this.#brand.accentsLight)}</style></head>`,
      `<body class="bg" style="margin:0;padding:0;background:${this.#c.bg};">`,
      `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}${'&#8202;&zwnj;&nbsp;'.repeat(12)}</div>`,
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg glow" bgcolor="${this.#c.bg}" style="background:${this.#c.bg};background-image:radial-gradient(900px 420px at 85% -10%, rgba(${rgb(this.#c.bridge)},.22), transparent 70%),radial-gradient(700px 360px at -10% 0%, rgba(${rgb(this.#c.faith)},.14), transparent 70%);">`,
      '<tr><td align="center" style="padding:36px 12px 48px;">',
      '<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;">',
      '<tr><td style="padding:0 8px 22px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>',
      `<td style="font-family:${SERIF};font-size:22px;font-weight:600;letter-spacing:-.2px;"><span class="ink" style="color:${this.#c.ink}">${esc(this.#brand.wordmark[0])}</span><span class="amber" style="color:${this.#c.faith}">${esc(this.#brand.wordmark[1])}</span></td>`,
      `<td align="right" class="faint" style="font-family:${SANS};font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:600;color:${this.#c.faint}">${esc(kicker)}</td>`,
      '</tr></table></td></tr>',
      `<tr><td class="card" style="background:${this.#c.surface};border:1px solid ${this.#c.line};border-radius:28px;overflow:hidden;">`,
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${this.#c.pink}" height="4" style="height:4px;line-height:4px;font-size:0;background:${this.#c.pink};background-image:${this.#gradient()};">&nbsp;</td></tr></table>`,
      `<div class="pad" style="padding:44px 44px 40px;">${body}</div>`,
      '</td></tr>',
      `<tr><td class="faint" style="padding:26px 12px 0;font-family:${SANS};font-size:12px;line-height:19px;color:${this.#c.faint};text-align:center">${footer}</td></tr>`,
      '</table></td></tr></table></body>',
      '</html>',
    ].join('\n');
  }

  eyebrow(text: string): string {
    return `<p class="eyebrow" style="margin:0 0 14px;font-family:${SANS};font-size:12px;font-weight:700;letter-spacing:2.4px;text-transform:uppercase;color:${this.#c.bridge}">${esc(text)}</p>`;
  }

  heading(text: string): string {
    return `<h1 class="h1 ink" style="margin:0 0 14px;font-family:${SERIF};font-weight:600;font-size:38px;line-height:44px;letter-spacing:-.6px;color:${this.#c.ink}">${esc(text)}</h1>`;
  }

  paragraph(text: string): string {
    return `<p class="muted" style="margin:0 0 18px;font-family:${SANS};font-size:16px;line-height:26px;color:${this.#c.muted}">${esc(text)}</p>`;
  }

  small(text: string): string {
    return `<p class="faint" style="margin:18px 0 0;font-family:${SANS};font-size:13px;line-height:20px;color:${this.#c.faint}">${esc(text)}</p>`;
  }

  rule(): string {
    return `<div class="line" style="border-top:1px solid ${this.#c.line};margin:26px 0 22px;font-size:0;line-height:0">&nbsp;</div>`;
  }

  button(label: string, href: string): string {
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 6px"><tr><td bgcolor="${this.#c.bridge}" style="border-radius:999px;background:${this.#c.bridge};background-image:${this.#gradient()};box-shadow:0 10px 30px rgba(255,122,156,.28)"><a href="${esc(href)}" style="display:inline-block;padding:17px 34px;font-family:${SANS};font-size:16px;font-weight:700;color:${this.#c.onAccent};text-decoration:none;border-radius:999px">${esc(label)}&nbsp;&rarr;</a></td></tr></table>`;
  }

  tiles(tiles: readonly EmailTile[]): string {
    const width = Math.floor(100 / tiles.length);
    const cells = tiles.map((t, i) => {
      const gap = i > 0 ? '<td class="tilegap" width="12" style="width:12px">&nbsp;</td>' : '';
      const value = t.accent
        ? `<span class="amber" style="color:${this.#c.faith}">${esc(t.value)}</span>`
        : esc(t.value);
      const detail = t.detail
        ? `<div class="muted" style="margin-top:4px;font-family:${SANS};font-size:13px;color:${this.#c.muted}">${esc(t.detail)}</div>`
        : '';
      return `${gap}<td class="tile tilebg" valign="top" style="background:${this.#c.surface2};border-radius:18px;padding:20px 20px 18px;width:${String(width)}%"><div class="ink" style="font-family:${SERIF};font-size:40px;line-height:44px;font-weight:600;color:${this.#c.ink}">${value}</div><div class="faint" style="margin-top:8px;font-family:${SANS};font-size:11px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:${this.#c.faint}">${esc(t.label)}</div>${detail}</td>`;
    });
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 26px"><tr>${cells.join('')}</tr></table>`;
  }

  week(days: readonly EmailDay[]): string {
    const lit = `background:${this.#c.faith};background-image:${this.#gradient()};color:${this.#c.onAccent};`;
    const dot = (d: EmailDay) => {
      switch (d.state) {
        case 'kept':
          return { cls: '', style: lit, mark: '&#10003;' };
        case 'todayKept':
          return { cls: '', style: lit, mark: '&#128293;' };
        case 'frozen':
          return {
            cls: 'freeze',
            style: `background:${this.#c.surface2};color:${this.#c.code};border:1px solid ${this.#c.code};width:36px;height:36px;line-height:36px;`,
            mark: '&#10052;',
          };
        case 'today':
          return {
            cls: 'dotoff',
            style: `background:${this.#c.surface2};border:1px dashed ${this.#c.faith};width:36px;height:36px;line-height:36px;`,
            mark: '&nbsp;',
          };
        default:
          return { cls: 'dotoff', style: `background:${this.#c.surface2};`, mark: '&nbsp;' };
      }
    };
    const cells = days.map((d) => {
      const { cls, style, mark } = dot(d);
      const isToday = d.state === 'today' || d.state === 'todayKept';
      return `<td align="center" style="padding:0 5px"><div class="${cls}" style="width:38px;height:38px;line-height:38px;border-radius:50%;font-size:16px;text-align:center;${style}">${mark}</div><div class="${isToday ? 'ink' : 'faint'}" style="margin-top:7px;font-family:${SANS};font-size:11px;font-weight:${isToday ? '700' : '600'};color:${isToday ? this.#c.ink : this.#c.faint}">${esc(d.label)}</div></td>`;
    });
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 30px"><tr>${cells.join('')}</tr></table>`;
  }

  meter({
    label,
    used,
    limit,
    percent,
  }: {
    label: string;
    used: string;
    limit: string;
    percent: number;
  }): string {
    const hot = percent >= 70;
    const fill = hot
      ? `background:${this.#c.faith};background-image:linear-gradient(90deg, ${this.#c.faith}, ${this.#c.pink})`
      : `background:${this.#c.bridge};background-image:linear-gradient(90deg, ${this.#c.bridge}, ${this.#c.code})`;
    return `<div style="margin:0 0 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="ink" style="font-family:${SANS};font-size:14px;font-weight:600;color:${this.#c.ink}">${esc(label)}</td><td align="right" class="muted" style="font-family:${SANS};font-size:13px;color:${this.#c.muted}">${esc(used)} of ${esc(limit)} &middot; <strong class="${hot ? 'amber' : 'ink'}" style="color:${hot ? this.#c.faith : this.#c.ink}">${String(percent)}%</strong></td></tr></table><div class="dotoff" style="margin-top:8px;height:8px;border-radius:99px;background:${this.#c.surface2};overflow:hidden"><div style="height:8px;width:${String(Math.min(percent, 100))}%;border-radius:99px;${fill}"></div></div></div>`;
  }

  code(text: string): string {
    return `<div class="codebg" style="margin:0 0 22px;background:${this.#c.bg};border:1px solid ${this.#c.line};border-radius:14px;padding:16px 18px;font-family:${MONO};font-size:13px;line-height:20px;color:${this.#c.code};word-break:break-all">${esc(text)}</div>`;
  }

  quote(text: string): string {
    return `<div style="border-left:3px solid ${this.#c.faith};padding:4px 0 4px 18px;margin:0 0 26px"><p class="ink" style="margin:0;font-family:${SERIF};font-size:19px;line-height:30px;color:${this.#c.ink};white-space:pre-wrap">${esc(text)}</p></div>`;
  }

  chips(chips: readonly { text: string; accent?: boolean }[]): string {
    const cells = chips.map((c, i) => {
      const style = c.accent
        ? `background:${this.#c.faith};color:${this.#c.onAccent};font-weight:600`
        : `background:${this.#c.surface2};color:${this.#c.ink}`;
      return `${i > 0 ? '<td width="8" style="width:8px">&nbsp;</td>' : ''}<td class="${c.accent ? '' : 'tilebg ink'}" style="border-radius:999px;padding:7px 14px;font-family:${SANS};font-size:13px;${style}">${esc(c.text)}</td>`;
    });
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px"><tr>${cells.join('')}</tr></table>`;
  }

  footer(lines: readonly string[], links: readonly EmailLink[] = []): string {
    const row = links.map(
      (l) =>
        `<a href="${esc(l.href)}" class="faint" style="color:${this.#c.faint}">${esc(l.text)}</a>`,
    );
    return [
      ...lines.map(esc),
      ...(row.length > 0 ? [row.join(' &nbsp;&middot;&nbsp; ')] : []),
    ].join('<br>');
  }

  #gradient(): string {
    return `linear-gradient(110deg, ${this.#c.faith}, ${this.#c.pink} 45%, ${this.#c.bridge})`;
  }
}

const DAY_NAMES = 'SunMonTueWedThuFriSat';
const dayIndex = (day: IsoDate) => new Date(`${day}T00:00:00.000Z`).getUTCDay();

/**
 * The last seven days for the daily email's strip, ending today. The streak's days are kept:
 * ending today when today already counts, else ending yesterday. Frozen days are not known
 * here (a freeze adds nothing to the streak's length), so a long streak simply fills the week.
 */
export function weekStrip(streak: number, activeToday: boolean, today: IsoDate): EmailDay[] {
  const lastKept = activeToday ? 0 : 1;
  return Array.from({ length: 7 }, (_, i) => {
    const back = 6 - i;
    if (back === 0) return { label: 'Today', state: activeToday ? 'todayKept' : 'today' };
    const day = addDays(today, -back);
    const kept = back >= lastKept && back < lastKept + streak;
    return {
      label: DAY_NAMES.slice(dayIndex(day) * 3, dayIndex(day) * 3 + 3),
      state: kept ? 'kept' : 'missed',
    };
  });
}
