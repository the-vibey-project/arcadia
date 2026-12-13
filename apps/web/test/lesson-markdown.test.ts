import { describe, expect, it } from 'vitest';
import { RUNNER_MARK } from '../lib/catalog-types';
import { compileLesson, inlineMathToText } from '../scripts/lesson-markdown';

describe('compileLesson', () => {
  it('turns run fences into placeholders and keeps ordinary code as code', async () => {
    const { html, runners } = await compileLesson(
      [
        'Intro.',
        '```python run',
        'print("hi")',
        '```',
        '```js',
        'const shown = true;',
        '```',
        '```javascript run',
        'console.log(1 < 2)',
        '```',
      ].join('\n'),
    );
    expect(runners).toEqual([
      { language: 'python', code: 'print("hi")' },
      { language: 'javascript', code: 'console.log(1 < 2)' },
    ]);
    expect(html).toContain('<div data-runner="0"></div>');
    expect(html).toContain('<div data-runner="1"></div>');
    expect(html).toContain('<pre><code class="language-js">const shown = true;');
    // The player splits on the mark: text, index, text, index, text.
    expect(html.split(RUNNER_MARK).filter((_, i) => i % 2 === 1)).toEqual(['0', '1']);
  });

  it('turns the manuscript callout markers into an aside, with Markdown inside', async () => {
    const { html } = await compileLesson(
      [
        'Before.',
        '',
        '[CALLOUT]',
        '',
        'God did not make you *wrong*.',
        '',
        'A second line.',
        '',
        '[/CALLOUT]',
        '',
        'After.',
        '',
        '[CALLOUT]',
        'Tight markers, no blank lines.',
        '[/CALLOUT]',
      ].join('\n'),
    );
    expect(html).not.toContain('[CALLOUT]');
    expect(html).not.toContain('[/CALLOUT]');
    expect(html).toContain(
      '<aside class="callout"><p>God did not make you <em>wrong</em>.</p>\n<p>A second line.</p>\n</aside>',
    );
    expect(html).toContain(
      '<aside class="callout"><p>Tight markers, no blank lines.</p>\n</aside>',
    );
    expect(html).toMatch(/<p>Before\.<\/p>[\s\S]*<p>After\.<\/p>/);
  });

  it('leaves an unclosed callout marker as ordinary text', async () => {
    const { html } = await compileLesson('[CALLOUT]\n\nNo closing marker.');
    expect(html).toContain('<p>[CALLOUT]</p>');
  });

  it('escapes raw HTML from a manuscript, and each lesson starts with no runners', async () => {
    const first = await compileLesson('<script>alert(1)</script>\n\n```py run\nx\n```');
    const second = await compileLesson('Plain.');
    expect(first.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(first.html).not.toContain('<script>');
    expect(second.runners).toEqual([]);
  });

  describe('figures drawn from a paper', () => {
    const figure = [
      '![Append <before> act.](../../figures/ledger-handoff.svg "Figure 3")',
      '',
      '**Figure 3.** Append *before* act; see `ledger`.',
      '',
      'After.',
    ].join('\n');

    it('becomes a figure whose image links to the drawing, with its caption', async () => {
      const { html } = await compileLesson(figure);
      expect(html).toBe(
        '<figure class="lesson-figure"><a href="../../figures/ledger-handoff.svg">' +
          '<img src="../../figures/ledger-handoff.svg" alt="Append &lt;before&gt; act." loading="lazy" decoding="async"></a>' +
          '<figcaption><strong>Figure 3.</strong> Append <em>before</em> act; see <code>ledger</code>.</figcaption></figure>\n' +
          '<p>After.</p>\n',
      );
    });

    it('leaves any other image as an image', async () => {
      const other = '![A photo](photo.png "Figure 1")\n\n**Figure 1.** Caption.';
      expect((await compileLesson(other)).html).not.toContain('<figure');
      const mismatched = figure.replace('**Figure 3.**', '**Figure 4.**');
      expect((await compileLesson(mismatched)).html).not.toContain('<figure');
    });
  });

  describe('math, for a book that opts in', () => {
    const text = [
      'State is $\\mathrm{state}(t) = f(x_{\\leq t})$, prices are $12 or $99, and `$x$` is code.',
      '',
      '$$\\Sigma = \\langle D, B \\rangle$$',
      '',
      'After.',
    ].join('\n');

    it('turns inline and block TeX into MathML, leaving prices and code alone', async () => {
      const { html } = await compileLesson(text, { math: true });
      expect(html.match(/<math/g)).toHaveLength(2);
      expect(html).toContain('<math display="block"');
      expect(html).toContain('prices are $12 or $99');
      expect(html).toContain('<code>$x$</code>');
      expect(html).toContain('<p>After.</p>');
    });

    it('leaves dollars as text for a book that does not opt in', async () => {
      const { html } = await compileLesson(text);
      expect(html).not.toContain('<math');
      expect(html).toContain('$$\\Sigma');
    });

    it('reads inline TeX as plain text for slides, prices and code untouched', () => {
      expect(inlineMathToText('If $x \\leq y$ then $5 or `$z$`.')).toBe('If x≤y then $5 or `$z$`.');
    });

    it('fails the build on bad TeX, naming the formula', async () => {
      await expect(compileLesson('A $\\frac{1}$ here.', { math: true })).rejects.toThrow(
        'bad TeX in a lesson: \\frac{1}',
      );
    });
  });
});
