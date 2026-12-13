import { describe, expect, it } from 'vitest';
import { SearchText, TRAINING_CRAWLERS } from '../src/seo/search-text';

const text = new SearchText();

describe('SearchText.description', () => {
  it('keeps whole sentences up to 155 characters', () => {
    const s = 'One short sentence. ' + 'Two '.repeat(40) + 'end.';
    expect(text.description(s)).toBe('One short sentence.');
  });

  it('keeps every sentence that fits', () => {
    expect(text.description('First one. Second one! Third one?')).toBe(
      'First one. Second one! Third one?',
    );
  });

  it('ends with an ellipsis only when no sentence fits', () => {
    const long = 'word '.repeat(60).trim() + '.';
    const d = text.description(long);
    expect(d.length).toBeLessThanOrEqual(155);
    expect(d.endsWith('…')).toBe(true);
    expect(d).not.toMatch(/\s…$/);
  });

  it('cuts a single unbroken word when nothing else fits', () => {
    expect(text.description('x'.repeat(200), 10)).toBe('xxxxxxxxx…');
  });

  it('removes Markdown from a summary', () => {
    expect(text.description('A **bold** idea from [the book](https://x.y) and `code`.')).toBe(
      'A bold idea from the book and code.',
    );
    expect(text.description('An *italic* and _underscored_ word.')).toBe(
      'An italic and underscored word.',
    );
  });

  it('folds whitespace and line breaks', () => {
    expect(text.description('Line one\n  continues here.')).toBe('Line one continues here.');
  });

  it('answers nothing for nothing', () => {
    expect(text.description('   ')).toBe('');
  });
});

describe('SearchText.robots', () => {
  const r = text.robots('https://learn.example');

  it('blocks every training crawler everywhere', () => {
    expect(TRAINING_CRAWLERS).toEqual(
      expect.arrayContaining(['GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot', 'Bytespider']),
    );
    for (const bot of TRAINING_CRAWLERS) expect(r).toContain(`User-agent: ${bot}\nDisallow: /\n`);
  });

  it('keeps everyone out of the API only, and never the app pages', () => {
    expect(r).toContain('User-agent: *\nDisallow: /api/\n');
    expect(r).not.toMatch(/Disallow: \/(account|review|challenge)/);
  });

  it('points to the sitemap', () => {
    expect(r.endsWith('Sitemap: https://learn.example/sitemap.xml\n')).toBe(true);
  });
});
describe('SearchText.robots without the training block', () => {
  it('lets every crawler read the site, still keeping /api/ out', () => {
    const open = new SearchText({ blockTraining: false }).robots('https://learn.example');
    expect(open.startsWith('User-agent: *\nDisallow: /api/\n')).toBe(true);
    expect(open).not.toContain(TRAINING_CRAWLERS[0] ?? 'GPTBot');
    expect(open).toContain('Sitemap: https://learn.example/sitemap.xml');
  });
});

describe('SearchText.sitemap', () => {
  it('writes escaped URLs with optional lastmod', () => {
    const xml = text.sitemap('https://learn.example', [
      { path: '/', lastmod: '2026-12-12' },
      { path: '/courses/a&b' },
    ]);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain(
      '<url><loc>https://learn.example</loc><lastmod>2026-12-12</lastmod></url>',
    );
    expect(xml).toContain('<url><loc>https://learn.example/courses/a&amp;b</loc></url>');
    expect(xml.trimEnd().endsWith('</urlset>')).toBe(true);
  });
});

describe('SearchText.description edge cases', () => {
  it('ends a sentence after a closing quote or bracket too', () => {
    expect(
      text.description('It opens with "all is vanity." The Preacher tests everything.', 40),
    ).toBe('It opens with "all is vanity."');
    expect(text.description('Grace (not works.) Faith follows from it in time.', 20)).toBe(
      'Grace (not works.)',
    );
    expect(text.description('Who is he?” The answer comes slowly, later on.', 15)).toBe(
      'Who is he?”',
    );
  });

  it('keeps a code span’s text exactly, emphasis marks and all', () => {
    expect(text.description('Call `__init__` and the `*loop` runners.')).toBe(
      'Call __init__ and the *loop runners.',
    );
  });
});

describe('the home page address', () => {
  // Pages declare a root canonical as the bare origin (vinext and Next.js write it that way), so
  // the sitemap and llms.txt name the home page exactly as the page itself does.
  it('is the bare origin in the sitemap and in llms.txt, as in the page', () => {
    const t = new SearchText();
    expect(t.sitemap('https://x.test', [{ path: '/' }])).toContain('<loc>https://x.test</loc>');
    const doc = {
      title: 'T',
      summary: 'S',
      sections: [{ title: 'P', links: [{ title: 'Home', path: '/' }] }],
    };
    expect(t.llms('https://x.test', doc)).toContain('- [Home](https://x.test)\n');
  });
});

describe('SearchText.llms', () => {
  it('writes llms.txt in the llmstxt.org shape', () => {
    const out = text.llms('https://learn.example', {
      title: 'Arcadia',
      summary: 'Courses.',
      sections: [
        {
          title: 'Sample Book',
          links: [
            { title: 'Feelings', path: '/courses/t/c/l', note: 'A summary.' },
            { title: 'Course', path: '/courses/t' },
          ],
        },
      ],
    });
    expect(out).toBe(
      '# Arcadia\n\n> Courses.\n\n## Sample Book\n\n' +
        '- [Feelings](https://learn.example/courses/t/c/l): A summary.\n' +
        '- [Course](https://learn.example/courses/t)\n',
    );
  });
});

describe('SearchText.jsonLd', () => {
  it('makes JSON-LD that cannot close its script tag', () => {
    expect(text.jsonLd({ name: '</script><b>&' })).toBe(
      '{"name":"\\u003c/script\\u003e\\u003cb\\u003e\\u0026"}',
    );
  });
});
