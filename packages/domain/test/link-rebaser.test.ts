import { describe, expect, it } from 'vitest';
import { LinkRebaser } from '../src/content/link-rebaser';
import type { Section } from '../src/content/interfaces/segmentation.interface';

const BASE = 'https://github.com/o/r/blob/main/docs/';
const doc = (sections: Section[]) => ({ bookSlug: 'b', sections });
const body = (text: string, sourceKey?: string) =>
  new LinkRebaser().rebase(
    doc([{ depth: 2, heading: 'h', body: text, ...(sourceKey ? { sourceKey } : {}) }]),
    { base: BASE, byKey: { '09': `${BASE}adr/` } },
  ).sections[0]?.body;

describe('LinkRebaser', () => {
  it('resolves relative links and images against the folder, keeping anchors and titles', () => {
    expect(body('See [config](CONFIGURATION.md#cli "Config") and ![d](img/a.png).')).toBe(
      `See [config](${BASE}CONFIGURATION.md#cli "Config") and ![d](${BASE}img/a.png).`,
    );
    expect(body('Up to [examples](../examples/).')).toBe(
      'Up to [examples](https://github.com/o/r/blob/main/examples/).',
    );
  });

  it("uses a file's own folder when its source key has one, else the base", () => {
    expect(body('[arch](../ARCHITECTURE.md)', '09')).toBe(`[arch](${BASE}ARCHITECTURE.md)`);
    expect(body('[a](0006.md)', '01')).toBe(`[a](${BASE}0006.md)`);
  });

  it('leaves absolute URLs, anchors, site paths and mail links alone', () => {
    const text = '[w](https://x.dev) [a](#top) [s](/courses) [m](mailto:a@b.c)';
    expect(body(text)).toBe(text);
  });

  it('copies code as it is: fenced blocks (both kinds) and inline spans', () => {
    const text = [
      '```md',
      '[x](a.md)',
      '```',
      '~~~',
      '[y](b.md)',
      '~~~',
      'Use `[z](c.md)` like [this](d.md), and ``[q](e.md)``.',
    ].join('\n');
    expect(body(text)).toBe(
      [
        '```md',
        '[x](a.md)',
        '```',
        '~~~',
        '[y](b.md)',
        '~~~',
        `Use \`[z](c.md)\` like [this](${BASE}d.md), and \`\`[q](e.md)\`\`.`,
      ].join('\n'),
    );
  });

  it('rebases a link whose text is code', () => {
    expect(body('see [`examples/README.md`](../examples/README.md#webhooks)')).toBe(
      'see [`examples/README.md`](https://github.com/o/r/blob/main/examples/README.md#webhooks)',
    );
  });

  it('keeps a shorter fence marker inside a longer fence', () => {
    const text = ['````', '```', '[x](a.md)', '````', '[y](b.md)'].join('\n');
    expect(body(text)).toBe(['````', '```', '[x](a.md)', '````', `[y](${BASE}b.md)`].join('\n'));
  });

  it('works without per-file folders', () => {
    const out = new LinkRebaser().rebase(doc([{ depth: 1, heading: 'h', body: '[a](b.md)' }]), {
      base: BASE,
    });
    expect(out.sections[0]?.body).toBe(`[a](${BASE}b.md)`);
  });
});
